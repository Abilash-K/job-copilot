// deno-lint-ignore-file no-explicit-any
// Usage: deno run --allow-read scripts/deno-smoke.ts file://$PWD/supabase/functions/jobs/handler.js
// Loads the bundled Edge Function handler under Deno and exercises the pure paths.
const mod = await import(Deno.args[0]);
const bad = await mod.handle({ action: "nope" }, {}, {});
console.log("validation status:", bad.status);
const thin = await mod.handle({ action: "add", title: "BA", text: "short" }, {}, {});
console.log("needs_text:", thin.body.outcome);
// Full add path against a stub PostgREST client + stub OpenRouter, to prove jobKey (node:crypto) + guard run in Deno.
const rows: Record<string, unknown[]> = {
  jobs: [],
  job_sources: [],
  scores: [],
  profiles: [{ profile_md: "SQL", master_resume_tex: "SQL", weights: null }],
};
function qb(table: string) {
  let data: unknown = rows[table];
  const api: any = {
    select: () => api,
    eq: () => api,
    in: () => api,
    or: () => api,
    limit: () => api,
    order: () => api,
    insert: (r: any) => {
      const row = { id: crypto.randomUUID(), first_seen: new Date().toISOString(), ...r };
      rows[table].push(row);
      data = row;
      return api;
    },
    upsert: (r: any) => {
      rows[table].push(r);
      data = null;
      return api;
    },
    update: () => api,
    single: () => api,
    maybeSingle: () => {
      data = Array.isArray(data) ? (data[0] ?? null) : data;
      return api;
    },
    then: (res: any) =>
      res({ data: table === "jobs" && Array.isArray(data) ? [] : data, error: null }),
  };
  return api;
}
const db = { from: qb };
const jd =
  "We are hiring a Business Analyst in Chennai to gather requirements, write user stories, run SQL analysis and build Power BI dashboards for stakeholders. 1-3 years experience. ".repeat(
    2,
  );
const fakeFetch = async () =>
  new Response(
    JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify({
              eligibility_gate: "PASS",
              language_gate: "PASS",
              location: "PASS",
              scores: { technical: 70, experience: 60, behavioral: 60, career: 80 },
              strengths: ["SQL"],
              gaps: ["Power BI"],
              keywords: ["SQL", "Power BI"],
              one_line_reason: "ok",
            }),
          },
        },
      ],
    }),
  );
const r = await mod.handle(
  { action: "add", title: "Business Analyst", company: "Zoho", text: jd },
  db,
  { OPENROUTER_API_KEY: "x", MODEL_TRIAGE: "a:free" },
  fakeFetch,
);
console.log(
  "add:",
  r.body.outcome,
  "| job_key:",
  (rows.jobs[0] as any)?.job_key,
  "| score:",
  r.body.score?.outcome,
);
