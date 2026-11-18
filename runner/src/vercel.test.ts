import { describe, expect, it } from "vitest";
import { budgetMs, handle } from "./vercel.js";
import type { runForUser } from "./orchestrate.js";

const RUN = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const env = {
  RUNNER_SECRET: "s3cret",
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_SERVICE_ROLE_KEY: "service",
};
const req = (body: unknown, auth = "Bearer s3cret") =>
  new Request("http://x/api/run", {
    method: "POST",
    headers: { authorization: auth, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

function fakeRun() {
  const calls: Parameters<typeof runForUser>[0][] = [];
  const run = (async (o: Parameters<typeof runForUser>[0]) => {
    calls.push(o);
    return { runId: o.runId!, sources: {}, rank: null };
  }) as typeof runForUser;
  return { run, calls };
}

describe("POST /api/run", () => {
  it("rejects a missing or wrong secret, and refuses everything when none is configured", async () => {
    const { run, calls } = fakeRun();
    const body = { kind: "fetch", source: "linkedin", run_id: RUN, user_id: USER };
    expect((await handle(req(body, "Bearer nope"), env, run)).response.status).toBe(401);
    expect((await handle(req(body, ""), env, run)).response.status).toBe(401);
    expect(
      (await handle(req(body, "Bearer "), { ...env, RUNNER_SECRET: "" }, run)).response.status,
    ).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("validates the body", async () => {
    const { run, calls } = fakeRun();
    const bad = [
      { kind: "fetch", run_id: RUN, user_id: USER }, // no source
      { kind: "fetch", source: "myspace", run_id: RUN, user_id: USER },
      { kind: "tailor", run_id: RUN, user_id: USER }, // tailoring stays on GitHub Actions
      { kind: "rank", run_id: "nope", user_id: USER },
    ];
    for (const b of bad) expect((await handle(req(b), env, run)).response.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("accepts with 202 and runs exactly one source inside the time budget", async () => {
    const { run, calls } = fakeRun();
    const { response, work } = await handle(
      req({ kind: "fetch", source: "freehire", run_id: RUN, user_id: USER, trigger: "manual" }),
      { ...env, RUNNER_DEADLINE_MS: "123000" },
      run,
    );
    expect(response.status).toBe(202);
    await work;
    expect(calls[0]).toMatchObject({
      userId: USER,
      runId: RUN,
      sources: ["freehire"],
      trigger: "manual",
      deadlineMs: 123000,
    });
  });

  it("kind=rank runs no sources", async () => {
    const { run, calls } = fakeRun();
    const { work } = await handle(req({ kind: "rank", run_id: RUN, user_id: USER }), env, run);
    await work;
    expect(calls[0]!.sources).toEqual([]);
  });
});

describe("budgetMs", () => {
  it("defaults to the Hobby 300 s cap minus a margin for the final write", () => {
    expect(budgetMs({})).toBe(260_000);
  });
});
