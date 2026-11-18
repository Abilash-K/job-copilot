# Job Hunt Copilot

Personal job-hunt web app: fetch → dedupe → score → tailor resume and cover letter → track. You apply manually; the app never submits applications.
Full spec: [`docs/JOB_COPILOT_BUILD_PLAN.md`](docs/JOB_COPILOT_BUILD_PLAN.md). Built phase by phase (spec section 13).

## Layout

```
apps/web/          React 18 + Vite + Tailwind 4 + shadcn/ui (new-york, Radix), Supabase email+password auth, PWA
packages/core/     jobKey + postingGuard (exact ports), dedupe, prefilter, triage scoring, coverage, pipeline
packages/sources/  JobSource contract (implementations in Phase 1–2)
packages/llm/      OpenRouter client: free-model fallback chains, JSON mode, Zod validation + one retry
runner/            fetch/rank/tailor orchestration; CLI (`pnpm runner ping|models|fetch|rank|tailor`), Vercel Function entry (src/vercel.ts)
api/run.js         GENERATED Vercel Function (`pnpm build:functions`): fetch/rank runs, one invocation per source
templates/         resume.cls (fixed), cover letter template, example master resume
supabase/          migrations (schema + RLS + storage), Edge Functions; functions-src/ = shared TS bundled into them
prompts/           LLM prompts (score, tailor_cv, reviewer, grounding_audit, cover_letter); `pnpm gen:prompts` embeds them
design/shadcn/     notes on the shadcn/ui setup, tokens and app helpers used by the web app
upstream/          git-ignored clones of the two MIT repos (reference only)
```

## Setup

Requires Node 22 and pnpm.

```sh
pnpm install
cp .env.example .env          # fill in the values
pnpm dev                      # http://localhost:5173
```

**Supabase** (free tier): create a project, then

1. `supabase link --project-ref <ref>` and `supabase db push`, or paste `supabase/migrations/*.sql` into the SQL editor.
2. Auth → Providers: keep **Email** enabled (sign-in is email + password). Auth → URL configuration: add your local URL and your Pages/Vercel URL as redirect URLs, plus `<url>/reset-password` for password resets.
3. Create your account from the app's "Create account" tab (confirm the email if confirmations are on), then turn off "Allow new users to sign up" (it's a personal app; the app then shows "Sign-ups are closed").
4. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` (and in the hosting provider's env).
5. Optional Google sign-in: enable the Google provider in Supabase, then set `VITE_AUTH_GOOGLE=true` to show "Continue with Google".

**Edge Function `jobs`** (manual add + scoring; Phase 1):

```sh
pnpm build:functions                                   # bundles shared TS into supabase/functions/jobs/handler.js
supabase secrets set OPENROUTER_API_KEY=… MODEL_TRIAGE=… OPENROUTER_APP_URL=https://<your-app>.pages.dev
supabase functions deploy jobs
```

**Fetch & rank runs** run as the Vercel Function `api/run.js`, deployed with the web app. `dispatch-run`
(pg_cron schedules and **Fetch now**) starts one run per source, so each source gets its own 5-minute budget
(Hobby) and a slow source can't hold up the others. A source that runs out of time keeps its recency window,
so the next run covers what it missed. Only one run ranks at a time (a lease), so parallel runs never spend
the LLM budget twice. Setup:

```sh
openssl rand -hex 32                                     # → RUNNER_SECRET, used on both sides
# Vercel (Production env): RUNNER_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENROUTER_API_KEY,
#   MODEL_TRIAGE, OPENROUTER_APP_URL, ADZUNA_APP_ID, ADZUNA_APP_KEY, APIFY_TOKEN, APIFY_MONTHLY_BUDGET_USD
supabase secrets set RUNNER_URL=https://<your-app>.vercel.app RUNNER_SECRET=…
```

Until `RUNNER_URL` is set, `dispatch-run` keeps using the GitHub Actions runner, so the switch can be made at any time.
`api/run.js` is committed (CI fails if it's stale): run `pnpm build:functions` after changing the runner or sources.

**Tailoring** (Phase 3): needs LaTeX, so it runs in the GitHub Actions runner (`kind=tailor`, dispatched by
the app's **Tailor** button through `dispatch-run`) or locally with `pnpm runner tailor --job <id>[,<id>] [--mode cover]`.

- Put your master resume (for `templates/resume/resume.cls`) in Settings with `% <EDIT:name>` … `% </EDIT:name>`
  zones; only zone text is ever edited. The resume is the only source of truth: tailoring rewords, reorders or trims it, never adds facts.
  `templates/resume/example/master.tex` is a worked example.
- Set the repo variables `MODEL_TAILOR` and `MODEL_REVIEW` (free models). One tailor uses ~6–10 LLM requests
  from the daily budget.
- Locally: TeX Live (`latexmk`) + Poppler (`pdfinfo`, `pdftotext`). Without TeX Live, `brew install tectonic poppler`
  and set `LATEX_ENGINE=tectonic`.
- Output: `docs/{user}/{job}/cv_v{n}.pdf|.tex` and `cover_v{n}.pdf|.tex` in Storage, plus a `documents` row with
  the edit diff, gaps, ATS report and before → after scores.

**Coverage & reliability** (Phase 4):

- **Watchlist growth:** Settings → Watchlist → _Detect ATS_ (one careers URL) or _Bulk import_ (paste up to 50
  URLs, optionally `Company, URL`). Detection runs server-side in the `jobs` Edge Function (`action:"detect_ats"`,
  2 URLs per call, private addresses refused); each hit is confirmed against its public feed before you add it.
  A board whose feed is merely slow (Lever) shows as "not confirmed" instead of "not found".
- **LinkedIn backup:** when the guest connector ends a cloud run `blocked_in_cloud`, the Apify actor in
  Settings → Apify → _LinkedIn backup_ runs in the same run (budget-guarded, ≤ LinkedIn's runs/day). The guest
  connector is re-probed once a day; local runs (`pnpm runner fetch --source linkedin`) never use the backup.
  Actor choice: `docs/apify-actor-report.md` §6 (`valig/linkedin-jobs-scraper`, off until you switch it on).
- **Health alerts:** a source with 0 results or a total failure 2 runs in a row turns red (badge on Runs, banner,
  card). Watchlist empties don't count (its feeds are filtered to BA titles). An Apify actor whose output stops
  mapping is flagged `schema_mismatch` with a "swap the actor" link. Every source runs in isolation: one throwing,
  misconfigured or out of budget never stops the others (`runner/src/orchestrate.test.ts`).

**Polish** (Phase 5): apply `supabase/migrations/20261119000000_phase5.sql` (`supabase db push`).

- **Follow-ups:** Mark as Applied defaults the reminder to +7 days. Due follow-ups show in the Inbox, the Tracker
  (badge + banner) and on the card: _Followed up_ (next reminder in 7 days), _In 2 days_, _Stop_.
- **Screening** stage between Applied and Interview; every funnel move is recorded in `status_events`.
- **Weekly funnel** (Tracker): applications → screens → interviews this week vs the 30-day plan targets
  (Settings → Search & sources → 30-day plan), plus the last 4 weeks. Weeks start Monday, IST.
- **Export CSV** on the Tracker (formula-safe, UTF-8 BOM for Excel).
- **Install:** Settings shows _Install Job Copilot_ (Android/desktop) or _Share → Add to Home Screen_ (iPhone);
  also in the account menu.
- **Empty and error states:** Retry on every failed load, "can't reach the server" when offline, an offline
  banner, "Job not found" for stale links, and a crash boundary that keeps the shell usable.

**OpenRouter**: set `OPENROUTER_API_KEY`, then `pnpm runner models` to list current `:free` models, choose some, set `MODEL_TRIAGE` (and `_TAILOR`, `_REVIEW`), then `pnpm llm:ping`.

**Deploy the frontend** (static): Cloudflare Pages or Vercel, root `apps/web`, build `pnpm build`, output `apps/web/dist`. SPA fallbacks (`_redirects`, `vercel.json`) are included.

## Checks

```sh
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm test:e2e                 # Playwright: Pixel 5, iPhone 13, desktop (mocked backend)
LATEX_ENGINE=tectonic pnpm exec vitest run runner/src/tailor.tex.test.ts   # 5 jobs → 1-page PDFs (real LaTeX)
deno run --allow-read scripts/deno-smoke.ts "file://$PWD/supabase/functions/jobs/handler.js"
```

## Credits

Ports logic from [ai-job-search](https://github.com/ai-job-search-dev/ai-job-search) and
[community-portals](https://github.com/ai-job-search-dev/community-portals) (MIT, © Mads Lorentzen and contributors).
See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
