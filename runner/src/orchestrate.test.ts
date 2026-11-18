/**
 * Phase 4 acceptance: breaking or disabling any one source never stops the others; health counters
 * drive the red badge; LinkedIn blocked in the cloud falls back to the Apify backup (budget-guarded).
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MemoryRepo } from "@jc/core/testing";
import { SourceError, type JobSource, type RawJob, type SourceId } from "@jc/sources";
import { nextHealth, runForUser, type BuiltSources, type SourceStats } from "./orchestrate.js";

// ------------------------------------------------------------------ tiny in-memory Supabase stand-in
type Row = Record<string, unknown>;
class FakeDb {
  tables: Record<string, Row[]> = {
    profiles: [{ user_id: "u1", filters: {} }],
    runs: [],
    source_state: [],
    jobs: [],
  };
  private seq = 0;
  from(table: string) {
    return new Query(this, table);
  }
  async rpc(name: string, args: Row) {
    const st = this.tables.source_state!;
    if (name === "claim_source") {
      let row = st.find((r) => r.user_id === args.p_user && r.source === args.p_source);
      if (!row) {
        row = {
          user_id: args.p_user,
          source: args.p_source,
          status: "ok",
          consecutive_errors: 0,
          consecutive_empty: 0,
          runs_today: 0,
          locked: false,
        };
        st.push(row);
      }
      if (row.locked) return { data: false, error: null };
      row.locked = true;
      return { data: true, error: null };
    }
    if (name === "release_source") {
      const row = st.find((r) => r.user_id === args.p_user && r.source === args.p_source);
      if (row) row.locked = false;
      return { data: null, error: null };
    }
    return { data: 0, error: null };
  }
  nextId() {
    return `id-${++this.seq}`;
  }
  state(source: string) {
    return this.tables.source_state!.find((r) => r.source === source);
  }
}

class Query implements PromiseLike<{ data: unknown; error: null }> {
  private filters: ((r: Row) => boolean)[] = [];
  private op: "select" | "update" | "insert" = "select";
  private payload: Row = {};
  private one: "single" | "maybe" | null = null;
  private returning = false;
  constructor(
    private db: FakeDb,
    private table: string,
  ) {}
  select() {
    if (this.op !== "select") this.returning = true;
    return this;
  }
  update(p: Row) {
    this.op = "update";
    this.payload = p;
    return this;
  }
  insert(p: Row) {
    this.op = "insert";
    this.payload = p;
    return this;
  }
  eq(c: string, v: unknown) {
    this.filters.push((r) => r[c] === v);
    return this;
  }
  in(c: string, v: unknown[]) {
    this.filters.push((r) => v.includes(r[c]));
    return this;
  }
  lt(c: string, v: unknown) {
    this.filters.push((r) => String(r[c] ?? "") < String(v));
    return this;
  }
  gte(c: string, v: unknown) {
    this.filters.push((r) => String(r[c] ?? "") >= String(v));
    return this;
  }
  order() {
    return this;
  }
  limit() {
    return this;
  }
  single() {
    this.one = "single";
    return this;
  }
  maybeSingle() {
    this.one = "maybe";
    return this;
  }
  private run() {
    const rows = (this.db.tables[this.table] ??= []);
    if (this.op === "insert") {
      const row = { id: this.db.nextId(), ...this.payload };
      rows.push(row);
      return this.returning || this.one ? (this.one ? row : [row]) : null;
    }
    const hit = rows.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      for (const r of hit) Object.assign(r, this.payload);
      return null;
    }
    return this.one ? (hit[0] ?? null) : hit;
  }
  then<A, B>(
    ok?: ((v: { data: unknown; error: null }) => A | PromiseLike<A>) | null,
    bad?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve()
      .then(() => ({ data: this.run(), error: null as null }))
      .then(ok, bad);
  }
}

// ------------------------------------------------------------------ fake sources
const job = (source: SourceId, n: number, company = "Acme Analytics"): RawJob => ({
  source,
  sourceJobId: `${source}-${n}`,
  url: `https://example.com/${source}/${n}`,
  title: `Business Analyst ${n}`,
  company,
  location: "Chennai, Tamil Nadu, India",
  description: "Business analyst role: requirements, SQL, stakeholder management, process mapping.",
});

function fakeSource(id: SourceId, search: JobSource["search"]): JobSource & { calls: number } {
  const s = {
    id,
    enabled: true,
    calls: 0,
    async search(q: Parameters<JobSource["search"]>[0]) {
      s.calls++;
      return search(q);
    },
    async health() {
      return { ok: true };
    },
  };
  return s;
}

const ok = (id: SourceId, count = 2) =>
  fakeSource(id, async () => [...Array(count)].map((_, i) => job(id, i)));
const empty = (id: SourceId) => fakeSource(id, async () => []);
const failing = (id: SourceId, code: SourceError["code"] = "network") =>
  fakeSource(id, async () => {
    throw new SourceError(code, `${id} is down`);
  });

let db: FakeDb;
let repo: MemoryRepo;
const run = (
  sources: SourceId[],
  available: BuiltSources["sources"],
  extra: Partial<Parameters<typeof runForUser>[0]> = {},
) =>
  runForUser({
    db: db as unknown as SupabaseClient,
    userId: "u1",
    sources,
    trigger: "cron",
    llm: null,
    env: {},
    repo,
    makeSources: async () => ({ sources: available, errors: {} }),
    ...extra,
  });

beforeEach(() => {
  db = new FakeDb();
  repo = new MemoryRepo();
});

describe("source isolation", () => {
  it("a failing source, a crashing source and a disabled source never stop the others", async () => {
    const crashing = ok("freehire");
    (crashing as unknown as { resetRun: () => void }).resetRun = () => {
      throw new TypeError("cannot read properties of undefined");
    };
    const r = await run(["watchlist", "linkedin", "adzuna", "freehire", "apify-naukri"], {
      watchlist: ok("watchlist"),
      adzuna: failing("adzuna"),
      freehire: crashing,
      "apify-naukri": ok("apify-naukri"),
      // linkedin: disabled → not built
    });
    expect(r.sources.watchlist!.fetched).toBe(2);
    expect(r.sources.linkedin!.skipped).toBe("disabled or not configured");
    expect(r.sources.adzuna!.errors.length).toBeGreaterThan(0);
    expect(r.sources.freehire!.errors[0]).toMatch(/cannot read properties/);
    expect(r.sources["apify-naukri"]!.fetched).toBeGreaterThan(0);
    expect(repo.jobs.size).toBeGreaterThan(0);
    // The run finishes (with errors), the lease of the crashing source is released.
    expect(db.tables.runs![0]!.status).toBe("done_with_errors");
    expect(db.state("freehire")!.locked).toBe(false);
  });

  it("a source whose setup failed is reported, the rest run", async () => {
    const r = await runForUser({
      db: db as unknown as SupabaseClient,
      userId: "u1",
      sources: ["watchlist", "adzuna"],
      trigger: "cron",
      llm: null,
      env: {},
      repo,
      makeSources: async () => ({
        sources: { adzuna: ok("adzuna") },
        errors: { watchlist: "setup failed: relation watchlist does not exist" },
      }),
    });
    expect(r.sources.watchlist!.skipped).toMatch(/setup failed/);
    expect(r.sources.adzuna!.fetched).toBeGreaterThan(0);
  });
});

describe("health: red after 2 bad runs in a row", () => {
  it("counts empty and failed runs, resets on success", async () => {
    await run(["adzuna"], { adzuna: failing("adzuna") });
    expect(db.state("adzuna")).toMatchObject({
      status: "degraded",
      consecutive_errors: 1,
      consecutive_empty: 1,
    });
    await run(["adzuna"], { adzuna: empty("adzuna") });
    expect(db.state("adzuna")).toMatchObject({
      status: "degraded",
      consecutive_errors: 0,
      consecutive_empty: 2,
    });
    await run(["adzuna"], { adzuna: ok("adzuna") });
    expect(db.state("adzuna")).toMatchObject({
      status: "ok",
      consecutive_errors: 0,
      consecutive_empty: 0,
    });
    expect(db.state("adzuna")!.last_success_at).toBeTruthy();
  });

  it("budget pause is not a failure; free sources keep running", async () => {
    const r = await run(["apify-indeed", "adzuna"], {
      "apify-indeed": failing("apify-indeed", "budget_exceeded"),
      adzuna: ok("adzuna"),
    });
    expect(db.state("apify-indeed")).toMatchObject({
      status: "budget_paused",
      consecutive_errors: 0,
      consecutive_empty: 0,
    });
    expect(r.sources.adzuna!.fetched).toBeGreaterThan(0);
  });

  it("an Apify actor whose output stops validating is flagged schema_mismatch", async () => {
    await run(["apify-naukri"], { "apify-naukri": failing("apify-naukri", "schema_mismatch") });
    expect(db.state("apify-naukri")!.status).toBe("schema_mismatch");
    expect(String(db.state("apify-naukri")!.last_error)).toMatch(/is down/);
  });

  it("nextHealth: watchlist feeds are often legitimately empty, so empties don't count", () => {
    const st: SourceStats = { fetched: 0, new: 0, dupes: 0, filtered: 0, closed: 0, errors: [] };
    const prev = { consecutive_empty: 5, consecutive_errors: 0 };
    expect(nextHealth("watchlist", st, prev, new Set())).toMatchObject({
      status: "ok",
      consecutiveEmpty: 0,
    });
    expect(nextHealth("adzuna", st, prev, new Set())).toMatchObject({
      status: "degraded",
      consecutiveEmpty: 6,
    });
  });
});

describe("LinkedIn → Apify backup when blocked in the cloud", () => {
  it("falls back in the same run, then skips the guest connector for the rest of the day", async () => {
    const guest = empty("linkedin");
    const backup = ok("apify-linkedin", 3);
    const avail = { linkedin: guest, "apify-linkedin": backup, adzuna: ok("adzuna") };

    // Run 1: 0 cards → still "ok" (one empty run), no backup.
    let r = await run(["linkedin", "adzuna"], avail);
    expect(db.state("linkedin")!.status).toBe("ok");
    expect(r.sources["apify-linkedin"]).toBeUndefined();

    // Run 2: 0 cards again → blocked_in_cloud → backup runs in the same run.
    r = await run(["linkedin", "adzuna"], avail);
    expect(db.state("linkedin")!.status).toBe("blocked_in_cloud");
    expect(r.sources["apify-linkedin"]).toMatchObject({ fallbackFor: "linkedin", fetched: 12 }); // 4 queries × 3;
    expect(r.sources.adzuna!.fetched).toBeGreaterThan(0);
    expect(guest.calls).toBe(8); // 4 queries × 2 runs

    // Run 3 (same day): guest not retried, backup runs straight away.
    r = await run(["linkedin"], avail);
    expect(guest.calls).toBe(8);
    expect(r.sources.linkedin!.skipped).toMatch(/already checked today/);
    expect(r.sources["apify-linkedin"]!.fetched).toBe(12);

    // Run 4: the backup honours LinkedIn's runs-per-day limit (default 2).
    r = await run(["linkedin"], avail);
    expect(r.sources["apify-linkedin"]!.skipped).toMatch(/daily limit/);
  });

  it("a blocked error falls back immediately; local runs never use the backup", async () => {
    const avail = {
      linkedin: failing("linkedin", "blocked"),
      "apify-linkedin": ok("apify-linkedin"),
    };
    let r = await run(["linkedin"], avail, { trigger: "local" });
    expect(db.state("linkedin")!.status).toBe("blocked_in_cloud");
    expect(r.sources["apify-linkedin"]).toBeUndefined();

    db = new FakeDb();
    r = await run(["linkedin"], avail);
    expect(r.sources["apify-linkedin"]!.fetched).toBe(8);
  });

  it("backup not configured: says so, nothing else breaks", async () => {
    const r = await run(["linkedin", "adzuna"], {
      linkedin: failing("linkedin", "blocked"),
      adzuna: ok("adzuna"),
    });
    expect(r.sources["apify-linkedin"]!.skipped).toMatch(/backup not configured/);
    expect(r.sources.adzuna!.fetched).toBeGreaterThan(0);
  });

  it("the backup is budget-guarded like every Apify source", async () => {
    const r = await run(["linkedin"], {
      linkedin: failing("linkedin", "blocked"),
      "apify-linkedin": failing("apify-linkedin", "budget_exceeded"),
    });
    expect(r.sources["apify-linkedin"]!.fetched).toBe(0);
    expect(db.state("apify-linkedin")!.status).toBe("budget_paused");
  });
});

describe("time budget and parallel runs (Vercel Functions)", () => {
  it("out of time mid-source: keeps the recency window so the next run covers the rest", async () => {
    const slow = fakeSource("adzuna", async () => {
      await new Promise((r) => setTimeout(r, 30));
      return [job("adzuna", 1), job("adzuna", 2)];
    });
    const r = await run(["adzuna"], { adzuna: slow }, { deadlineMs: 10 });
    expect(r.sources.adzuna!.truncated).toBe(true);
    expect(db.state("adzuna")!.last_window_end).toBeUndefined();
    expect(db.state("adzuna")!.locked).toBe(false);

    const full = await run(["adzuna"], { adzuna: ok("adzuna") });
    expect(full.sources.adzuna!.truncated).toBeUndefined();
    expect(db.state("adzuna")!.last_window_end).toBeTruthy();
  });

  it("only one run ranks at a time: a second run skips ranking instead of double-spending", async () => {
    db.tables.source_state!.push({ user_id: "u1", source: "rank", locked: true });
    const lines: string[] = [];
    const r = await run(
      ["adzuna"],
      { adzuna: ok("adzuna") },
      { llm: {} as never, log: (l) => lines.push(l) },
    );
    expect(r.rank).toBeNull();
    expect(lines).toContain("rank: another run is ranking, skipped");
    expect(db.state("rank")!.locked).toBe(true); // someone else's lease is left alone
  });
});
