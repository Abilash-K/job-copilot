import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dispatch } from "./dispatch.js";

const J1 = "11111111-1111-4111-8111-111111111111";
const J2 = "22222222-2222-4222-8222-222222222222";

/** Just enough of the PostgREST builder for dispatchTailor. */
function fakeAdmin(ownedIds: string[]) {
  const inserts: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  let seq = 0;
  const builder = (table: string) => {
    const state: { op?: string; row?: Record<string, unknown>; ids?: string[] } = {};
    const b: Record<string, unknown> = {
      select: () => b,
      eq: () => b,
      in: (_c: string, ids: string[]) => ((state.ids = ids), b),
      insert: (row: Record<string, unknown>) => ((state.op = "insert"), (state.row = row), b),
      update: (row: Record<string, unknown>) => ((state.op = "update"), updates.push(row), b),
      single: async () => {
        inserts.push({ table, ...state.row });
        return { data: { id: `run-${++seq}` }, error: null };
      },
      maybeSingle: async () => ({ data: null, error: null }),
      then: (res: (v: unknown) => unknown) =>
        res(
          table === "jobs"
            ? {
                data: (state.ids ?? []).filter((i) => ownedIds.includes(i)).map((id) => ({ id })),
                error: null,
              }
            : { data: null, error: null },
        ),
    };
    return b;
  };
  return { admin: { from: builder } as unknown as SupabaseClient, inserts, updates };
}

const env = { GITHUB_DISPATCH_TOKEN: "t", GITHUB_REPO: "o/r" };

describe("dispatch kind=tailor", () => {
  it("creates a tailor run and dispatches the runner with job_ids", async () => {
    const { admin, inserts } = fakeAdmin([J1, J2]);
    const calls: { url: string; body: { inputs: Record<string, string> } }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    const r = await dispatch({
      raw: { kind: "tailor", job_ids: [J1, J2] },
      admin,
      userId: "u1",
      env,
      fetchImpl,
    });
    expect(r.status).toBe(202);
    expect(inserts[0]).toMatchObject({ table: "runs", kind: "tailor", job_ids: [J1, J2] });
    expect(calls[0]!.body.inputs).toMatchObject({
      kind: "tailor",
      job_ids: `${J1},${J2}`,
      mode: "full",
      run_id: "run-1",
      user_id: "u1",
    });
  });

  it("refuses cron calls, missing ids and other users' jobs", async () => {
    const { admin } = fakeAdmin([J1]);
    const base = {
      admin,
      env,
      fetchImpl: (async () => new Response(null, { status: 204 })) as unknown as typeof fetch,
    };
    expect(
      (await dispatch({ ...base, raw: { kind: "tailor", job_ids: [J1] }, userId: null })).status,
    ).toBe(403);
    expect((await dispatch({ ...base, raw: { kind: "tailor" }, userId: "u1" })).status).toBe(400);
    expect(
      (await dispatch({ ...base, raw: { kind: "tailor", job_ids: [J1, J2] }, userId: "u1" }))
        .status,
    ).toBe(404);
  });

  it("marks the run failed when GitHub dispatch fails", async () => {
    const { admin, updates } = fakeAdmin([J1]);
    const r = await dispatch({
      raw: { kind: "tailor", job_ids: [J1], mode: "cover" },
      admin,
      userId: "u1",
      env: {},
      fetchImpl: (async () => new Response(null, { status: 204 })) as unknown as typeof fetch,
    });
    expect(r.status).toBe(502);
    expect(updates[0]).toMatchObject({ status: "failed" });
  });
});

describe("dispatch kind=fetch|rank → Vercel /api/run (RUNNER_URL set)", () => {
  const venv = { RUNNER_URL: "https://jc.example.com/", RUNNER_SECRET: "s3cret" };
  const capture = (status = 202) => {
    const calls: { url: string; auth: string; body: Record<string, string> }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({
        url,
        auth: new Headers(init.headers).get("authorization") ?? "",
        body: JSON.parse(String(init.body)),
      });
      return new Response(null, { status });
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  };

  it("starts one run and one invocation per source, in parallel", async () => {
    const { admin, inserts } = fakeAdmin([]);
    const { calls, fetchImpl } = capture();
    const r = await dispatch({
      raw: { kind: "fetch", sources: ["linkedin", "adzuna"] },
      admin,
      userId: "u1",
      env: venv,
      fetchImpl,
    });
    expect(r.status).toBe(202);
    expect(inserts.map((i) => i.sources)).toEqual([["linkedin"], ["adzuna"]]);
    expect(calls.map((c) => c.url)).toEqual([
      "https://jc.example.com/api/run",
      "https://jc.example.com/api/run",
    ]);
    expect(calls[0]!.auth).toBe("Bearer s3cret");
    expect(calls.map((c) => c.body.source).sort()).toEqual(["adzuna", "linkedin"]);
    expect(calls[0]!.body).toMatchObject({ kind: "fetch", user_id: "u1", trigger: "manual" });
    expect(
      (r.body as { dispatched: { runs: { via: string }[] }[] }).dispatched[0]!.runs.every(
        (x) => x.via === "vercel",
      ),
    ).toBe(true);
  });

  it("kind=rank is a single run with no source", async () => {
    const { admin, inserts } = fakeAdmin([]);
    const { calls, fetchImpl } = capture();
    await dispatch({ raw: { kind: "rank" }, admin, userId: "u1", env: venv, fetchImpl });
    expect(inserts).toHaveLength(1);
    expect(calls[0]!.body).toMatchObject({ kind: "rank" });
    expect(calls[0]!.body.source).toBeUndefined();
  });

  it("a refused invocation marks only that run failed and is reported", async () => {
    const { admin, updates } = fakeAdmin([]);
    const { fetchImpl } = capture(401);
    const r = await dispatch({
      raw: { kind: "fetch", sources: ["freehire"] },
      admin,
      userId: "u1",
      env: venv,
      fetchImpl,
    });
    expect(r.status).toBe(202);
    expect(updates[0]).toMatchObject({ status: "failed" });
    expect(JSON.stringify(r.body)).toMatch(/Runner dispatch failed: HTTP 401/);
  });

  it("without RUNNER_URL, still falls back to GitHub Actions", async () => {
    const { admin } = fakeAdmin([]);
    const { calls, fetchImpl } = capture(204);
    await dispatch({
      raw: { kind: "fetch", sources: ["linkedin", "adzuna"] },
      admin,
      userId: "u1",
      env,
      fetchImpl,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toMatch(/api\.github\.com\/repos\/o\/r\/actions\/workflows\/runner\.yml/);
  });
});
