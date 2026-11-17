import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dispatch } from "./dispatch.js";

const J1 = "11111111-1111-4111-8111-111111111111";
const J2 = "22222222-2222-4222-8222-222222222222";

/** Just enough of the PostgREST builder for dispatchTailor. */
function fakeAdmin(ownedIds: string[]) {
  const inserts: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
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
        return { data: { id: "run-1" }, error: null };
      },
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
