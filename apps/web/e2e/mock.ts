import type { Page, Route } from "@playwright/test";

/** Minimal in-memory stand-in for Supabase REST + the `jobs` Edge Function, for UI tests only. */
export interface MockJob {
  id: string;
  title: string;
  company: string;
  location: string;
  url: string;
  status: string;
  overall: number | null;
  verdict: string | null;
  technical: number;
  experience: number;
  behavioral: number;
  career: number;
  strengths: string[];
  gaps: string[];
  keyword_coverage: number | null;
  sources: string[];
  description: string;
  guard_flag: string | null;
  applied_at: string | null;
  channel: string | null;
  follow_up_on: string | null;
  skip_kind: string | null;
  status_reason: string | null;
}

/** Password accepted by the mocked `/auth/v1/token?grant_type=password` endpoint. */
export const GOOD_PASSWORD = "correct-horse-battery";

const fakeUser = (email: string) => ({
  id: "00000000-0000-0000-0000-000000000001",
  email,
  aud: "authenticated",
  role: "authenticated",
  app_metadata: { provider: "email" },
  user_metadata: {},
  created_at: new Date().toISOString(),
});

export async function signIn(page: Page) {
  await page.addInitScript(() => {
    const exp = Math.floor(Date.now() / 1000) + 86400;
    localStorage.setItem(
      "sb-127-auth-token",
      JSON.stringify({
        access_token: "e2e",
        refresh_token: "e2e",
        token_type: "bearer",
        expires_in: 86400,
        expires_at: exp,
        user: {
          id: "00000000-0000-0000-0000-000000000001",
          email: "e2e@example.com",
          aud: "authenticated",
          app_metadata: {},
          user_metadata: {},
          created_at: new Date().toISOString(),
        },
      }),
    );
  });
}

export async function mockBackend(page: Page) {
  const jobs: MockJob[] = [];
  const auth: { endpoint: string; body: Record<string, unknown> }[] = [];
  const profile = {
    user_id: "00000000-0000-0000-0000-000000000001",
    full_name: "",
    profile_md: "",
    master_resume_tex: "",
    weights: null as null | Record<string, number>,
    filters: null as unknown,
  };
  // Phase 2 state
  const runs: Record<string, unknown>[] = [];
  const sourceState: Record<string, unknown>[] = [
    {
      source: "freehire",
      status: "ok",
      last_run_at: new Date().toISOString(),
      last_success_at: new Date().toISOString(),
      last_error: null,
      consecutive_errors: 0,
      consecutive_empty: 0,
    },
    {
      source: "linkedin",
      status: "blocked_in_cloud",
      last_run_at: new Date().toISOString(),
      last_success_at: null,
      last_error: "HTTP 999 from LinkedIn",
      consecutive_errors: 2,
      consecutive_empty: 0,
    },
  ];
  const watchlist: Record<string, unknown>[] = [];
  /** Phase 3: tailored documents, keyed by job id (empty by default → "No tailored documents yet"). */
  const documents: Record<string, Record<string, unknown>[]> = {};
  const dispatches: unknown[] = [];
  // Phase 5 state
  const statusEvents: { job_id: string; to_status: string; at: string }[] = [];
  const followUps: Record<string, unknown>[] = [];
  /** Signed Storage URLs the app asked for (PDF preview / download). */
  const signed: { file: string; download: string | null }[] = [];
  const param = (u: URL, k: string) => u.searchParams.get(k);
  const byId = (u: URL) =>
    jobs.find((j) => `eq.${j.id}` === (param(u, "id") ?? param(u, "job_id")));
  const reply = (route: Route, body: unknown, wantsObject: boolean) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(wantsObject && Array.isArray(body) ? (body[0] ?? null) : body),
    });

  await page.route("http://127.0.0.1:54321/**", async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const obj = (req.headers()["accept"] ?? "").includes("vnd.pgrst.object");
    const path = u.pathname;
    if (path.startsWith("/storage/v1/object/sign/docs/")) {
      // Signed URL for a private PDF; `download` sets the saved file name.
      const file = decodeURIComponent(path.slice("/storage/v1/object/sign/docs/".length));
      signed.push({ file, download: param(u, "download") });
      return route.fulfill({ json: { signedURL: `/storage/v1/object/sign/docs/${file}?token=t` } });
    }
    if (path === "/functions/v1/jobs") {
      const b = req.postDataJSON();
      if (b.action === "detect_ats") {
        // Phase 4: greenhouse/lever URLs are detected, everything else is "not found".
        const results = (b.lines as { url: string; company?: string }[]).map((l) => {
          const m = l.url.match(/(greenhouse\.io|lever\.co)\/([\w-]+)/);
          return m
            ? {
                url: l.url,
                ok: true,
                ats: m[1]!.startsWith("greenhouse") ? "greenhouse" : "lever",
                boardSlug: m[2],
                company: l.company ?? m[2]!.charAt(0).toUpperCase() + m[2]!.slice(1),
              }
            : {
                url: l.url,
                ok: false,
                company: l.company ?? "Unknown",
                error: "No supported ATS found",
              };
        });
        return route.fulfill({ json: { results } });
      }
      if (b.action === "add") {
        const same = jobs.find(
          (j) =>
            j.company.toLowerCase().startsWith((b.company ?? "").toLowerCase().slice(0, 5)) &&
            b.company,
        );
        if (same) {
          return route.fulfill({
            json: {
              outcome: "merged",
              jobId: same.id,
              reason: "fuzzy_key",
              locked: ["applied", "dismissed"].includes(same.status),
            },
          });
        }
        const j: MockJob = {
          id: `00000000-0000-4000-8000-00000000000${jobs.length + 1}`,
          title: b.title,
          company: b.company ?? "",
          location: b.location ?? "Chennai",
          url: b.url ?? "https://manual.invalid/pasted/x",
          status: "ranked",
          overall: 77,
          verdict: "Strong Fit",
          technical: 80,
          experience: 70,
          behavioral: 60,
          career: 90,
          strengths: ["SQL", "User stories"],
          gaps: ["No Tableau certification"],
          keyword_coverage: 0.6,
          sources: ["manual"],
          description: b.text ?? "",
          guard_flag: null,
          applied_at: null,
          channel: null,
          follow_up_on: null,
          skip_kind: null,
          status_reason: null,
        };
        jobs.push(j);
        return route.fulfill({
          json: { outcome: "inserted", jobId: j.id, score: { outcome: "scored" } },
        });
      }
      return route.fulfill({ json: { outcome: "cached" } });
    }
    if (path === "/rest/v1/job_cards") {
      if (param(u, "id") && !byId(u))
        return route.fulfill({
          status: 406,
          json: {
            code: "PGRST116",
            message: "Cannot coerce the result to a single JSON object",
            details: "The result contains 0 rows",
          },
        });
      if (param(u, "id")) return reply(route, [byId(u)], obj);
      const st = (param(u, "status") ?? "").replace(/^in\.\(|\)$/g, "").split(",");
      return reply(
        route,
        jobs.filter((j) => st.includes(j.status)),
        obj,
      );
    }
    if (path === "/rest/v1/jobs") {
      const j = byId(u);
      if (req.method() === "PATCH" && j) {
        Object.assign(j, req.postDataJSON());
        return route.fulfill({ status: 204, body: "" });
      }
      return reply(
        route,
        j ? [{ description: j.description, employment_type: "Full-time" }] : [],
        obj,
      );
    }
    if (path === "/rest/v1/scores") {
      const j = byId(u);
      return reply(
        route,
        j
          ? [
              {
                ...j,
                eligibility_gate: "PASS",
                language_gate: "PASS",
                location_verdict: "PASS",
                reasons: "Solid BA fit.",
                keywords: ["SQL", "Tableau"],
                model: "fake:free",
                created_at: new Date().toISOString(),
              },
            ]
          : [],
        obj,
      );
    }
    if (path === "/rest/v1/job_sources" && !param(u, "job_id") && !param(u, "id")) {
      return reply(
        route,
        [{ source: "freehire" }, { source: "freehire" }, { source: "watchlist" }],
        obj,
      );
    }
    if (path === "/rest/v1/job_sources") {
      const j = byId(u);
      return reply(
        route,
        j ? [{ source: "manual", url: j.url, seen_at: new Date().toISOString() }] : [],
        obj,
      );
    }
    if (path === "/rest/v1/applications" && req.method() === "PATCH") {
      const j = byId(u)!;
      Object.assign(j, req.postDataJSON());
      followUps.push({ job_id: j.id, action: "snooze", ...req.postDataJSON() });
      return route.fulfill({ status: 204, body: "" });
    }
    if (path === "/rest/v1/applications" && !param(u, "job_id")) {
      // Phase 5 funnel: every application's date.
      return reply(
        route,
        jobs.filter((j) => j.applied_at).map((j) => ({ job_id: j.id, applied_at: j.applied_at })),
        obj,
      );
    }
    if (path === "/rest/v1/status_events") return reply(route, statusEvents, obj);
    if (path === "/rest/v1/rpc/log_follow_up") {
      const b = req.postDataJSON();
      const j = jobs.find((x) => x.id === b.p_job_id)!;
      Object.assign(j, {
        follow_up_on: b.p_next,
        followed_up_at: new Date().toISOString(),
        follow_up_count: ((j as { follow_up_count?: number }).follow_up_count ?? 0) + 1,
      });
      followUps.push({ job_id: j.id, action: "log", next: b.p_next });
      return route.fulfill({ status: 204, body: "" });
    }
    if (path === "/rest/v1/applications") {
      const j = byId(u);
      return reply(
        route,
        j?.applied_at
          ? [
              {
                applied_at: j.applied_at,
                channel: j.channel,
                notes: null,
                follow_up_on: j.follow_up_on,
              },
            ]
          : [],
        obj,
      );
    }
    if (path === "/rest/v1/rpc/mark_applied") {
      const b = req.postDataJSON();
      const j = jobs.find((x) => x.id === b.p_job_id)!;
      Object.assign(j, {
        status: "applied",
        applied_at: b.p_applied_at,
        channel: b.p_channel,
        follow_up_on: b.p_follow_up_on,
      });
      return route.fulfill({ status: 204, body: "" });
    }
    if (path === "/rest/v1/profiles") {
      if (req.method() === "PATCH") {
        Object.assign(profile, req.postDataJSON());
        return route.fulfill({ status: 204, body: "" });
      }
      return reply(route, [profile], obj);
    }
    if (path.startsWith("/auth/v1/")) {
      const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
      auth.push({ endpoint: path.slice("/auth/v1/".length), body });
      if (path === "/auth/v1/token" && param(u, "grant_type") === "password") {
        if (body.password !== GOOD_PASSWORD)
          return route.fulfill({
            status: 400,
            json: { code: "invalid_credentials", msg: "Invalid login credentials" },
          });
        return route.fulfill({
          json: {
            access_token: "e2e",
            refresh_token: "e2e",
            token_type: "bearer",
            expires_in: 86400,
            expires_at: Math.floor(Date.now() / 1000) + 86400,
            user: fakeUser(String(body.email)),
          },
        });
      }
      // Email confirmation on: the user is created but no session is returned.
      if (path === "/auth/v1/signup") return route.fulfill({ json: fakeUser(String(body.email)) });
      if (path === "/auth/v1/recover") return route.fulfill({ json: {} });
      if (path === "/auth/v1/logout") return route.fulfill({ status: 204, body: "" });
    }
    if (path === "/functions/v1/dispatch-run") {
      dispatches.push(req.postDataJSON());
      const run = {
        id: `run-${runs.length + 1}`,
        kind: "fetch",
        trigger: "manual",
        status: "queued",
        sources: ["linkedin", "adzuna", "freehire"],
        started_at: new Date().toISOString(),
        finished_at: null,
        stats: null,
        progress: {},
        log: null,
      };
      runs.unshift(run);
      return route.fulfill({
        status: 202,
        json: {
          dispatched: [
            {
              userId: profile.user_id,
              runs: [{ id: run.id, sources: run.sources, via: "github-actions" }],
              notes: [],
            },
          ],
        },
      });
    }
    if (path === "/rest/v1/runs") {
      // Tailor runs are looked up per job; fetch runs live in `runs` (Phase 2).
      if (param(u, "kind") === "eq.tailor") return reply(route, [], obj);
      return reply(route, runs, obj);
    }
    if (path === "/rest/v1/documents") {
      const id = (param(u, "job_id") ?? "").replace(/^eq\./, "");
      return reply(route, documents[id] ?? [], obj);
    }
    if (path === "/rest/v1/source_state") return reply(route, sourceState, obj);
    if (path === "/rest/v1/apify_spend")
      return reply(route, [{ source: "apify-naukri", cost_usd: 0.42 }], obj);
    if (path === "/rest/v1/llm_usage") return reply(route, [{ requests: 7 }], obj);
    if (path === "/rest/v1/watchlist") {
      if (req.method() === "POST") {
        const body = req.postDataJSON();
        for (const r of Array.isArray(body) ? body : [body])
          watchlist.push({
            id: `w${watchlist.length + 1}`,
            last_polled: null,
            last_error: null,
            careers_url: null,
            ...r,
          });
        return route.fulfill({ status: 201, body: "" });
      }
      if (req.method() === "PATCH") {
        const w = watchlist.find((x) => `eq.${x.id}` === param(u, "id"));
        if (w) Object.assign(w, req.postDataJSON());
        return route.fulfill({ status: 204, body: "" });
      }
      if (req.method() === "DELETE") {
        const i = watchlist.findIndex((x) => `eq.${x.id}` === param(u, "id"));
        if (i >= 0) watchlist.splice(i, 1);
        return route.fulfill({ status: 204, body: "" });
      }
      return reply(route, watchlist, obj);
    }
    return route.fulfill({ status: 404, json: { message: `unmocked ${req.method()} ${path}` } });
  });
  return {
    jobs,
    profile,
    auth,
    runs,
    sourceState,
    watchlist,
    dispatches,
    documents,
    statusEvents,
    followUps,
    signed,
  };
}

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  if (overflow > 0) throw new Error(`horizontal overflow of ${overflow}px on ${page.url()}`);
}

/** A tailored CV + cover letter pair for one job (Phase 3 panel fixtures). */
export function sampleDocuments(): Record<string, unknown>[] {
  const now = new Date().toISOString();
  return [
    {
      id: "d1",
      kind: "cv",
      version: 1,
      created_at: now,
      pdf_path: "u/j/cv_v1.pdf",
      tex_path: "u/j/cv_v1.tex",
      body_text: null,
      edits: [
        {
          id: "e1",
          zone: "summary",
          old: "Comfortable with SQL, Excel and stakeholder workshops.",
          new: "Comfortable with SQL, Power BI, Excel and stakeholder workshops.",
          reason: "posting asks for Power BI",
          source_fact: "Built a Power BI dashboard tracking carrier on-time performance",
          problems: [],
        },
      ],
      grounding_report: { dropped: [] },
      layout_report: { pages: 1, trims: 0 },
      ats_report: { ok: true, problems: [], warnings: [] },
      report: {
        before: { coverage: 0.52, overall: 64 },
        after: { coverage: 0.71, overall: 70 },
        gaps: [
          {
            text: "Tableau certification",
            why: "Asked for in the posting; not in your resume, so not added",
          },
        ],
        warnings: [],
      },
    },
    {
      id: "d2",
      kind: "cover_letter",
      version: 1,
      created_at: now,
      pdf_path: "u/j/cover_v1.pdf",
      tex_path: null,
      body_text:
        "Dear Hiring Manager,\n\nI am applying for the Business Analyst role. At Amazon I built a Power BI dashboard tracking carrier on-time performance and ran stakeholder workshops to turn requests into user stories.\n\nI would welcome the chance to bring the same rigour to your team.\n\nSincerely,\nPriya",
      edits: null,
      grounding_report: { removed: [] },
      layout_report: { pages: 1, words: 210 },
      ats_report: null,
      report: null,
    },
  ];
}
