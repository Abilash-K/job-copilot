# Job Hunt Copilot: Build Spec for Claude Code

> **For Claude Code:** this is the full build spec. Read it end to end before writing code. Build **one phase at a time** (section 13). At the end of each phase, run its tests and acceptance checks, show me the result, and wait for my go-ahead before starting the next phase. When something in this spec conflicts with what you find in the upstream repos, tell me; don't silently pick one.

---

## 1. What we are building

A personal, hosted web app that:

1. **Fetches jobs** from several sources, either on demand (a "Fetch now" button) or on a schedule (weekday mornings).
2. **Removes duplicates**, both within one run and across every past run and every source. A job I've already seen or applied to never comes back as new.
3. **Scores every job 0–100 against my resume**, with reasons and honest gaps, and ranks them.
4. For the jobs I pick: **writes a cover letter** and **tailors my LaTeX resume** to the job description to raise the match, **compiles it to PDF**, and **re-scores** it (before vs after).
5. Shows everything in a **React dashboard**. I **apply manually**, click "Applied", and the app **tracks the application** so it's never shown again.

**Owner profile (for defaults):** Aishwarya Ramakrishnan, Chennai, India. Target roles: Business Analyst, Associate Business Analyst, Product Analyst, Business Systems Analyst. About 2 years' experience (Amazon QA with BA work, plus a current BA internship), MBA in Business Analytics. One-page LaTeX resume.

### Non-goals (do NOT build)

- **No auto-apply.** The app never submits applications or fills in employer forms.
- **No logging into job sites** with my account, no CAPTCHA solving, no proxy rotation to dodge bot blocks.
- **No made-up resume content.** Tailoring may only reword, reorder, emphasise or trim facts that already exist in my master resume or profile. A missing skill is reported as a gap, never added (section 8).

---

## 2. Reuse first: what we take from upstream

Two MIT-licensed repos already solve much of this. **Clone both into `/upstream` (git-ignored), read the files listed below, and port the logic to TypeScript.** Keep their rules; only change what the hosted architecture forces. Add an attribution note to `README.md` and `THIRD_PARTY_NOTICES.md` (both repos are MIT, so keep their copyright notices).

- Framework: https://github.com/ai-job-search-dev/ai-job-search
- Portals: https://github.com/ai-job-search-dev/community-portals

### 2.1 What exists upstream, and what we do with it

| Upstream file | What it does | Our use |
|---|---|---|
| `community-portals/portals/global/linkedin-search/cli/src/helpers.ts` (+ `commands/search.ts`, `commands/detail.ts`) | LinkedIn **public guest endpoints** (`/jobs-guest/jobs/api/seeMoreJobPostings/search`, `/jobs-guest/jobs/api/jobPosting/{id}`). Regex parsing of job cards and detail pages, `htmlFetch` with exponential backoff and jitter on 429/5xx, 15 s timeout, `stripInvisible`, `visibleHtml`, `jobageToTPR`, `workTypeFlag`, and `isActive` detection for closed postings. Zero dependencies. | **Port almost verbatim** into `packages/sources/linkedin`. Keep its tests (`cli/tests/*.test.ts`) and adapt them to Vitest. Location string: `"Chennai, Tamil Nadu, India"`, plus a `"India"` + remote search. |
| `community-portals/portals/global/freehire-search/` (`url-reference.md`, `cli/src/helpers.ts`) | Client for the freehire.me public JSON API: `GET /api/v1/agent/jobs/search` (full descriptions), `/api/v1/jobs/{slug}`, facets `countries=in`, `posted_within_days`, `work_mode`. Backoff on 429/5xx; fails fast on connection errors. | **Port** into `packages/sources/freehire`. ⚠ freehire is **tech-focused**, so BA coverage for India is unknown. Phase 2 must measure it (section 4) and disable the source if it returns almost nothing. |
| `community-portals/portals/dk/*` | Danish job boards. | Ignore, except as reference implementations of the **portal contract** (search/detail, JSON output, error codes on stderr, tests for retry, timeout and hidden text). |
| `ai-job-search/tools/job_key.py` | **Canonical dedup key.** `slugify` (NFKD, Latin fold table, `+`→`plus`, `#`→`sharp`), length caps (company 40, title 60) **plus a sha1 hash of the full slug** so truncation is deterministic, and a fallback to a URL numeric id or a name hash for non-Latin text (`_lost_letters`). | **Port exactly** to `packages/core/jobKey.ts`. Port `tests/test_job_key.py` cases into Vitest so the keys are byte-identical. |
| `ai-job-search/tools/scrape_state.py` (`candidates`, `store`) | Dedup rules before fetching details: skip if the URL was seen under any key, skip if company+title was seen, skip if company+role is in the tracker, dedupe within the run. | Port into `packages/core/dedupe.ts`, then extend with cross-source matching (section 6). |
| `ai-job-search/tools/rank_state.py` | Ranking state machine. Agent statuses `scored`, `expired` and `unreachable`; expiry sweep by deadline; `closing_soon` within 7 days; never re-scores a `ranked` job unless forced. | Port the statuses and the sweep into `packages/core/rankState.ts`. |
| `ai-job-search/tools/posting_guard.py` + `stripInvisible`/`visibleHtml` | **Prompt-injection and hidden-text guard** for third-party job text: strips invisible Unicode, tag characters, hidden CSS blocks and comments, and flags instruction-like text. | Port to `packages/core/postingGuard.ts`. **Every job description passes through it before any LLM call.** If a job is flagged, show ⚠ in the UI. |
| `.claude/skills/job-application-assistant/04-job-evaluation.md` | **Scoring rubric.** Eligibility gate, language gate, and dimension tables: Technical 0–100, Experience 0–100, Behavioral 0–100, Career Alignment 0–100, Location pass/fail. **Weights: Technical 30%, Experience 25%, Behavioral 15%, Career 30%** (location unweighted, used as a veto). Verdict bands. | Copy the dimension tables into `prompts/score.md`. Keep the weights as config (section 7). |
| `.claude/commands/rank.md` | Batch triage flow: parallel scorers, vetoes, deadline urgency, an expiry sweep, and a rule that scores come from posting text only. | Use as the spec for `runner/rank.ts`. |
| `.claude/commands/apply.md` | **Drafter → reviewer → revise** loop, a **factual grounding audit** (every tailored line must trace to the profile or master CV), "every posting requirement is matched or honestly gapped", compile → layout check → **ATS text-layer and keyword check**. | Spec for `runner/tailor.ts` (section 8). Copy its grounding-audit and reviewer instructions into `prompts/`. |
| `.claude/skills/job-application-assistant/05-cv-templates.md`, `06-cover-letter-templates.md`, `03-writing-style.md` | CV and cover-letter writing rules and style. | Adapt into `prompts/tailor_cv.md` and `prompts/cover_letter.md`. Change "CV = 2 pages" to **1 page**. |
| `cover_letters/cover.cls`, `cover_example.tex`, OpenFonts | XeLaTeX cover-letter class. | Optional cover-letter PDF template. |
| `tools/verify_pdf.py`, `tools/verify_layout.py` | PDF text-layer and keyword checks, page count, orphaned headings. | Port the checks used in section 8.4 (Python is fine in the runner). |
| `.claude/commands/html-report.md`, `outcome.md` | Offline dashboard and status vocabulary. | UI reference for statuses and follow-ups. |
| `.claude/commands/add-portal.md` | How to build a new job-board connector safely (robots.txt, no auth-walled sites). | Follow it when writing any new source. |

**Not upstream, so we build it:** Naukri, Indeed and Wellfound via **Apify** scrapers (section 4.2), a **company career-page watchlist** via public ATS feeds (section 4.3), and the hosted web app itself. Upstream is a local Claude Code workflow written mostly as Markdown instructions, not a deployable app. **No email/Gmail integration of any kind** (owner decision).

---

## 3. Architecture

### 3.1 Why it isn't "just React"

- A browser can't call LinkedIn, Naukri and similar sites directly: CORS blocks it and the sites block bots.
- API keys can't live in the frontend.
- LaTeX can't compile in a browser or in a free serverless function.
- **LinkedIn's guest endpoints block cloud and datacenter IPs far more than home IPs.** Fetching from Vercel or Actions may fail.

So we split the work across three parts: a **web app**, a **database/API**, and **one runner** that does the heavy work. The same runner code can run in GitHub Actions *or* on my laptop.

```
┌──────────────────────┐   "Fetch now" / "Tailor"   ┌─────────────────────────┐
│ React app (Vite)     │ ─────────────────────────► │ Supabase Edge Function  │
│ Vercel / CF Pages    │                            │ dispatch-run            │
│ Supabase Auth login  │ ◄── realtime run status ── │ (holds GitHub token)    │
└─────────┬────────────┘                            └───────────┬─────────────┘
          │ reads/writes (RLS)                                  │ workflow_dispatch
          ▼                                                     ▼
┌──────────────────────┐                            ┌─────────────────────────┐
│ Supabase Postgres    │ ◄──── writes results ───── │ RUNNER (Node/TS)        │
│ + Storage (PDFs)     │                            │ GitHub Actions: cron +  │
└──────────────────────┘                            │ dispatch, TeX Live      │
                                                    │ ── or ──                │
                                                    │ local: `pnpm runner`    │
                                                    │ (home IP for LinkedIn)  │
                                                    └─────────────────────────┘
```

### 3.2 Stack (all free tiers to start)

| Layer | Choice | Notes |
|---|---|---|
| Frontend | React 18 + Vite + TypeScript, TanStack Query, React Router, Tailwind + shadcn/ui | Static build. **Supabase does not host frontends**, so deploy the static build to Cloudflare Pages or Vercel (free; static hosting only, no servers there). Everything else is Supabase |
| Backend (everything) | **Supabase**: Postgres, Auth with magic link, Storage (PDFs), Realtime, Edge Functions (`dispatch-run`, manual-add scoring, OpenRouter calls for single jobs), `pg_cron` + `pg_net` for schedules | **Row Level Security on every table.** The free tier pauses after about 7 days without activity, so the daily cron keeps it awake |
| Runner | Node 20 + TypeScript (`tsx`), Python 3.11 only for the PDF checks | One codebase with two entry points: GitHub Actions and local CLI |
| Schedule | Supabase `pg_cron` → Edge Function → GitHub `workflow_dispatch` | 08:30 IST = `0 3 * * 1-5` UTC. The daily run also keeps the free Supabase project from pausing |
| LaTeX | TeX Live in Actions (`xu-cheng/latex-action` or `apt-get install texlive-latex-extra texlive-xetex latexmk`) | Local runner uses the installed TeX |
| LLM | **OpenRouter** (one OpenAI-compatible API, `https://openrouter.ai/api/v1/chat/completions`, key `OPENROUTER_API_KEY`) | Model per task as an ordered list of **free** models (section 14, decision 1): `MODEL_TRIAGE`, `MODEL_TAILOR`, `MODEL_REVIEW`. Use `response_format` JSON / structured output where the chosen model supports it; otherwise validate with Zod and retry once. Send the `HTTP-Referer` and `X-Title` headers. Free `:free` models are rate-limited: on 429, try the next free model in the list, then queue the work for the next run |
| Tests | Vitest (TS), pytest (PDF checks), Playwright (one end-to-end smoke test) | |

**Private repo.** It will hold my profile and resume.

---

## 4. Job sources

Each source implements one interface (mirroring the upstream portal contract):

```ts
interface JobSource {
  id: string;                       // "linkedin" | "watchlist" | "adzuna" | "freehire" | "apify-naukri" | "apify-indeed" | "apify-wellfound" | "apify-linkedin" | "manual"
  enabled: boolean;
  search(q: SearchQuery): Promise<RawJob[]>;    // ≤ ~25 results per query
  detail?(raw: RawJob): Promise<RawJob>;        // full description when search lacks it
  health(): Promise<{ ok: boolean; note?: string }>;
}
interface RawJob {
  source: string; sourceJobId?: string; url: string;
  title: string; company: string; location?: string; workMode?: "remote"|"hybrid"|"onsite";
  postedAt?: string; deadline?: string; employmentType?: string;
  description?: string; salary?: { min?: number; max?: number; currency?: string };
  raw?: unknown;
}
```

| # | Source | Method | Cost | Phase | Notes |
|---|---|---|---|---|---|
| 1 | **LinkedIn** | Port of `linkedin-search` (guest endpoints), run in our runner | Free | 2 | Personal use, low volume: ≤ 4 queries × 25 results per run, 1–2 s between requests. If blocked from Actions (section 14, decision 4), fall back to the local runtime or the Apify LinkedIn scraper (section 4.2). |
| 2 | **Company career pages (watchlist)** | Official public ATS job feeds (section 4.3) | Free | 2 | **Closest to real-time.** Polled every 30 min. Jobs often appear here before LinkedIn or Naukri. Never blocked. |
| 3 | **Adzuna API** | New adapter (official API, free key) | Free | 2 | Check that India (`in`) is supported. Use `what`, `where=Chennai`, `max_days_old`. |
| 4 | **freehire.me** | Port of `freehire-search` (public JSON API) | Free | 2 | Tech-focused. Measure BA coverage (`countries=in`, `posted_within_days=14`); if fewer than 5 relevant jobs a week, `enabled=false` by default. |
| 5 | **Naukri** | **Apify** scraper (section 4.2) | Apify free $5/month credit | 2 | The main BA job board in India. Daily + on "Fetch now". |
| 6 | **Indeed** | **Apify** scraper (section 4.2) | Apify credit | 2 | Daily + on "Fetch now". |
| 7 | **Wellfound** | **Apify** scraper (section 4.2) | Apify credit | 2 | Daily + on "Fetch now". Many Wellfound startups also appear in the watchlist via their ATS. |
| 8 | **Manual add** | Paste a URL or job description in the UI | Free | 1 | Always available. If the URL can't be fetched, I paste the JD text. |

**Removed:** Gmail / job-alert emails (owner decision: they aren't real-time), and JSearch (paid beyond a tiny tier).

### 4.1 What "real-time" means here
No job site pushes jobs to us. "Real-time" = **fresh on demand plus frequent polling**:
- **"Fetch now" button:** runs every enabled source immediately; results appear in the Inbox within about 1–3 minutes (Realtime progress bar per source).
- **Watchlist:** every 30 minutes (free, cheap).
- **LinkedIn + Adzuna + freehire:** every 2–3 hours on weekdays, 08:00–20:00 IST (configurable).
- **Apify sources (Naukri, Indeed, Wellfound):** once a day at 08:30 IST, plus each "Fetch now", **within the monthly budget** (section 4.2). Each run asks only for jobs posted since the last successful run (min 24 h window), so we pay only for new jobs.
- All schedules and frequencies are editable in Settings.

### 4.2 Apify integration (Naukri, Indeed, Wellfound, and LinkedIn backup)

**Why Apify:** Naukri, Indeed and Wellfound have no free public API and block scrapers. Apify-hosted scrapers ("actors") run on Apify's own infrastructure and proxies, so cloud-IP blocking is their problem, not ours. The Apify free plan gives **$5 of platform credit per month** (no rollover; check https://apify.com/pricing at build time).

**Adapter design (`packages/sources/apify`):**
- One generic `ApifyActorSource` + a **per-site mapper** (`naukri.ts`, `indeed.ts`, `wellfound.ts`, `linkedin.ts`) that converts the actor's output into `RawJob`.
- **The actor is configuration, not code:** `sources.apify.<site> = { actorId, input template, maxItems, detailMode }` editable in Settings. Third-party actors vary in quality and price and can disappear, so I must be able to swap one without a code change. Each mapper validates the output with Zod; unknown shapes fail loudly with a sample in the run log.
- Call the actor via the Apify API: `POST https://api.apify.com/v2/acts/{actorId}/runs?waitForFinish=60`, then read `GET /v2/datasets/{defaultDatasetId}/items`. Or `run-sync-get-dataset-items` for short runs. Token = `APIFY_TOKEN` (server-side secret only).
- **Inputs:** queries from Settings ("business analyst", "associate business analyst", "product analyst", "business systems analyst"), location Chennai + India remote, sort by newest, **recency = since last successful run**, `maxItems` per query (default 25).
- **Detail mode off by default:** many actors charge much more for full descriptions. Fetch list results first, run the dedupe + deterministic pre-filter (section 7), then fetch details (via the actor's detail mode or the job URL) **only for jobs that pass**.

**Choosing actors (Phase 2 task, report to me before enabling):**
- For each site, shortlist 2–3 actors from the Apify Store. Starting candidates seen in Nov 2026 (re-check prices and status):
  - Naukri: `santamaria-automations/naukri-scraper`, `srd836/naukri-jobs-scraper`, `valig/naukri-jobs-scraper`
  - Indeed: `igolaizola/indeed-jobs-scraper`
  - Wellfound: `igolaizola/wellfound-jobs-scraper`
- Compare: price per 1,000 results (list vs detail mode), per-run start fee, number of users and runs, success rate, last update date, India support, and whether output includes job id, URL, posted date, company and description.
- Run each candidate once with `maxItems=10` and show me a comparison table + recommended pick per site. Store the pick in Settings.

**Budget guard (hard rule, no surprises):**
- Monthly cap `APIFY_MONTHLY_BUDGET_USD` default **4.50** (under the $5 free credit), editable in Settings.
- Before every Apify call: estimate the cost (`maxItems × price + start fee`). If `spent_this_month + estimate > cap`, **skip the call**, log `budget_exceeded`, and show a banner "Apify budget reached; Naukri/Indeed/Wellfound paused until <1st of next month>". Free sources keep running.
- After every call: record the actual cost from the run's usage info (Apify run object `usageTotalUsd` or equivalent; verify the field name) in `source_usage`.
- Settings shows: spent this month, remaining, cost per site, projected month-end spend.
- Expected spend: about 50 new BA jobs/day × 22 weekdays ≈ 1,100 jobs/month, roughly **$1–2/month** on actors priced around $0.5–1 per 1,000. Report the real numbers after week 1.

### 4.3 Company career-page watchlist (free, near real-time)

Many product companies, GCCs and startups host jobs on ATS platforms with **public, unauthenticated JSON feeds** meant for embedding job boards:

| ATS | Public endpoint (verify each at build time) |
|---|---|
| Greenhouse | `https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true` |
| Lever | `https://api.lever.co/v0/postings/{company}?mode=json` |
| Ashby | `https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true` |
| SmartRecruiters | `https://api.smartrecruiters.com/v1/companies/{company}/postings` |
| Workable | `https://apply.workable.com/api/v1/widget/accounts/{account}` |

- **Watchlist in Settings:** company name + ATS type + board slug. An **"Detect ATS" helper** takes a careers-page URL and finds the ATS and slug from known URL patterns.
- Seed the list with ~20 Chennai/India-remote product companies and GCCs; Claude Code proposes them, I approve. Only include companies whose careers page actually uses one of these ATSs; verify each slug returns 200.
- Filter feed results by title keywords + location (Chennai / India / Remote) **before** saving.
- Poll every 30 min with conditional requests (ETag/If-Modified-Since where supported) and stagger companies so we never burst.
- Workday-hosted career sites are out of scope for now (no stable public feed).

**Search queries** (config, editable in the UI): `"business analyst"`, `"associate business analyst"`, `"product analyst"`, `"business systems analyst"`. Location: Chennai + India remote. Recency: last 7 days by default.

---

## 5. Data model (Supabase / Postgres)

Every table has `user_id uuid references auth.users` with the RLS policy `user_id = auth.uid()`. The runner uses the service role.

```sql
create table profiles (
  user_id uuid primary key references auth.users,
  full_name text, location text, target_roles text[], min_salary_lpa numeric,
  deal_breakers jsonb,
  filters jsonb,                -- section 14 decision 5: blocklists, keywords, sources, schedule, budgets, models          -- {"max_years_required":4,"relocation":false,"languages":["English","Tamil"]}
  profile_md text,              -- facts bank (port of 01-candidate-profile.md)
  master_resume_tex text,       -- my one-page LaTeX resume
  weights jsonb default '{"technical":30,"experience":25,"behavioral":15,"career":30}'
);

create type job_status as enum (
  'new','skipped','ranked','shortlisted','tailored','applied',
  'interview','offer','rejected','withdrawn','expired','unreachable','dismissed');

create table jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  job_key text not null,                 -- from jobKey.ts (ported job_key.py)
  fuzzy_key text not null,               -- section 6.2
  title text, company text, location text, work_mode text,
  url text, description text, description_hash text,
  posted_at date, deadline date, employment_type text, salary jsonb,
  first_seen timestamptz default now(), last_seen timestamptz default now(),
  status job_status default 'new',
  guard_flag text,                       -- posting_guard verdict
  unique (user_id, job_key)
);

create table job_sources (               -- one job, many sightings (cross-posting)
  job_id uuid references jobs on delete cascade,
  source text, source_job_id text, url text, seen_at timestamptz default now(),
  primary key (job_id, source, url)
);

create table scores (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references jobs on delete cascade,
  kind text check (kind in ('triage','post_tailor')),
  technical int, experience int, behavioral int, career int,
  location_verdict text, language_gate text, eligibility_gate text,
  overall int, verdict text, strengths text[], gaps text[], reasons text,
  keyword_coverage numeric,              -- deterministic ATS coverage, 0–1
  model text, rubric_version text, created_at timestamptz default now()
);

create table documents (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references jobs on delete cascade,
  kind text check (kind in ('cv','cover_letter')),
  tex text, pdf_path text,               -- Supabase Storage path
  edits jsonb,                           -- [{old,new,reason,source_fact}]
  grounding_report jsonb, layout_report jsonb, ats_report jsonb,
  version int default 1, created_at timestamptz default now()
);

create table applications (
  job_id uuid primary key references jobs on delete cascade,
  applied_at timestamptz, channel text,  -- "company site", "LinkedIn", "Naukri", "referral"
  cv_document_id uuid, cover_document_id uuid,
  follow_up_on date, notes text
);

create table watchlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null, company text, ats text check (ats in ('greenhouse','lever','ashby','smartrecruiters','workable')),
  board_slug text, careers_url text, enabled boolean default true,
  last_polled timestamptz, last_etag text, last_error text
);

create table source_usage (            -- Apify budget guard (section 4.2)
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null, source text, run_id uuid,             -- runs.id
  provider_run_id text, items int, cost_usd numeric(10,4),
  month text,                          -- 'YYYY-MM'
  created_at timestamptz default now()
);

create table runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid, kind text,               -- fetch | rank | tailor
  trigger text,                          -- cron | manual | local
  status text, started_at timestamptz, finished_at timestamptz,
  stats jsonb,                           -- {"fetched":120,"new":14,"dupes":106,"scored":14,"errors":[...]}
  log text
);
```

---

## 6. Duplicate removal

### 6.1 Exact identity (ported from upstream)
- `job_key = makeKey(company, title, url)`, ported **exactly** from `job_key.py`.
- Port the `scrape_state.candidates` rules: skip if the URL is in `job_sources` under any job; skip if `job_key` exists; skip if company+role matches an `applications` row.

### 6.2 Cross-source matching (new, because the same job appears on LinkedIn, Naukri, Indeed, a company's own ATS and Adzuna)
- `fuzzy_key = slug(company_normalised) + "|" + slug(title_normalised) + "|" + slug(city)`, where:
  - **Company normalisation** strips `pvt ltd`, `private limited`, `ltd`, `llp`, `inc`, `technologies`, `india`, and punctuation.
  - **Title normalisation** strips seniority noise like `- Chennai`, `(Remote)` and requisition ids, and maps `Sr.`→`senior`, `BA`→`business analyst`.
- Two jobs are the same if:
  - their `fuzzy_key` is equal and both were posted within 30 days of each other, **or**
  - same normalised company + title-token Jaccard ≥ 0.8 + description SimHash distance ≤ 3.
- On a match: **merge** (add a `job_sources` row and update `last_seen`), never insert a second job.
- **Mass-posting detection** (from `scrape.md` Step 2.5): the same company posting near-identical descriptions in several cities becomes one job, with the other cities noted.

### 6.3 Applied lock
- Once a job has `status in ('applied','interview','offer','rejected','withdrawn')`, or the user dismisses it, **it never shows as new again**, even if it reappears from another source or under a new URL.

**Tests:** port `test_job_key.py`, plus fixtures for the same job on LinkedIn and Adzuna with different URLs and title suffixes (merged), and two different roles at the same company (not merged).

---

## 7. Scoring and ranking

**Pipeline per new job:**
1. **Guard:** `postingGuard(description)`. Strip hidden text and flag instruction-like text. The cleaned text is the only text the LLM sees.
2. **Deterministic pre-filter** (no LLM cost):
   - years required parsed by regex (`(\d+)\+?\s*(years|yrs)`) > `deal_breakers.max_years_required` → `skipped` with the reason
   - location not Chennai/India/remote → `skipped`
   - keyword overlap with the profile skill list below 10% → `skipped`
   - Record the reason for every skip; skipped jobs stay visible in a "Filtered out" tab.
3. **LLM triage score** (from `rank.md` + `04-job-evaluation.md`):
   - The prompt includes the profile facts bank, the cleaned JD and the rubric tables.
   - The output **must** be JSON validated with Zod. Retry once on invalid JSON:
     ```json
     {"eligibility_gate":"PASS|FAIL","language_gate":"PASS|FLAG|FAIL","location":"PASS|FLAG|FAIL",
      "scores":{"technical":0,"experience":0,"behavioral":0,"career":0},
      "strengths":["..."],"gaps":["..."],"deadline":"YYYY-MM-DD|null","employment_type":"...",
      "one_line_reason":"..."}
     ```
   - `overall = Σ(score × weight) / 100` using `profiles.weights`. Defaults are the upstream values: 30/25/15/30.
   - Any `FAIL` gate → vetoed (shown in an "Excluded" list with the reason, never ranked).
4. **Deterministic keyword coverage:** pull the required skills and keywords from the JD (LLM extraction, cached per `description_hash`), then measure the fraction present in the master resume text. This is the **ATS-style score** that tailoring tries to raise.
5. **Rank:** sort by `overall` (desc). Ties go to a nearer deadline, then newer `posted_at`. Mark 🔥 if the deadline is within 7 days. Run the expiry sweep (port of `rank_state.py sweep`).
6. **Honesty rule (from upstream):** gaps are always listed, and a weak fit gets a low score even at a famous company.

**Cost controls:** free models only (section 14); daily request budget; batch 5 jobs per LLM call; cache by `description_hash`; never re-score a `ranked` job unless the user clicks "Re-score"; use the cheaper model for triage and the stronger one for tailoring (both set in env).

---

## 8. Tailoring the resume and writing the cover letter

Runs only when I click **Tailor** on a job (or bulk-tailor my top N).

### 8.1 Inputs
- `master_resume_tex` with **editable zones marked by comments**:
  ```latex
  % <EDIT:summary> ... % </EDIT:summary>
  % <EDIT:amazon_bullets> ... % </EDIT:amazon_bullets>
  % <EDIT:intern_bullets> ... % </EDIT:intern_bullets>
  % <EDIT:skills> ... % </EDIT:skills>
  ```
  Everything outside these zones (name, contact, education, dates, employers, titles) is **locked**. The runner rejects any edit that touches locked text.
- `profile_md`: the facts bank (port the structure of `01-candidate-profile.md`). This is the only source of truth for claims.

### 8.2 Drafter → reviewer → revise (port of `apply.md` Steps 2–4)
1. **Drafter LLM** returns structured edits only, never a whole new file:
   `[{zone, old, new, reason, source_fact}]`. `source_fact` must quote the line in the profile or master resume that supports the edit.
   Allowed: reword, reorder bullets, reorder skills, surface JD keywords **that the facts support**, trim to fit one page.
   Forbidden: new employers, titles, dates, metrics, tools or certifications not in the facts.
2. **Grounding audit** (deterministic + LLM):
   - Every number in `new` must appear in the facts.
   - Every tool or skill in `new` must appear in the facts.
   - A second LLM with fresh context gets the facts + edits and answers `GROUNDED | UNGROUNDED` for each edit, with a reason.
   - Ungrounded edits are dropped and listed in the UI as "Gaps (not added)".
3. **Reviewer LLM** critiques against the JD (missed requirements, weak phrasing). The drafter revises once.

### 8.3 Cover letter
- 200–250 words, plain and specific: why this company (from the JD text only, no invented company facts) + 2 proof points from the facts + a short close. No buzzword stacks.
- Same grounding audit.
- Output: Markdown + PDF (simple LaTeX template or upstream `cover.cls` via XeLaTeX).

### 8.4 Compile and verify (port of `apply.md` Step 5)
1. `latexmk -pdf` (or `-xelatex`) in the runner, with a 60 s timeout.
2. **Page count must equal 1** (`pdfinfo`). If over, ask the drafter to trim (up to 2 loops), else fail with a clear message.
3. **ATS text-layer check** (port of `verify_pdf.py`): extract the text (`pdftotext`) and check that the name, email and phone are present, the reading order is sane, and there are no ligature or garbled characters.
4. **Re-score:** recompute keyword coverage and run a `post_tailor` LLM score. Store both. **The UI shows before → after** (for example "Keyword coverage 52% → 71%, Overall 64 → 70") plus a diff of every edit with its `source_fact`.
5. Upload the PDF and `.tex` to Supabase Storage at `docs/{user}/{job_id}/cv_v{n}.pdf`.

---

## 9. Dashboard (React)

| Page | What it shows |
|---|---|
| **Inbox** (default) | New ranked jobs, sorted by score. Each card shows the score ring, title, company, location/work mode, source icons (all sources it was seen on), days since posted, 🔥 deadline, ⚠ guard flag, top 3 strengths and gaps. Actions: **Shortlist**, **Dismiss**, **Open posting**. |
| **Shortlist** | Jobs I picked. Actions: **Tailor** (shows run progress via Realtime), **Re-score**. |
| **Job detail** | Full JD (cleaned), score breakdown table, gaps, tailored CV PDF preview + edit diff + before/after scores, cover letter (editable text box, regenerate), **Download PDF**, **Copy cover letter**, **Mark as Applied** (dialog: date, channel, notes, follow-up date = +7 days default). |
| **Tracker** | Kanban: Applied → Interview → Offer / Rejected / Withdrawn. Shows days since applied and follow-ups due today. Export CSV. |
| **Filtered out / Excluded** | Pre-filtered and vetoed jobs with reasons, so I can audit the filters. A "Restore" button sends one back to Inbox. |
| **Runs** | History of runs (trigger, counts: fetched/new/dupes/scored/errors) and per-source health. **Fetch now** button. |
| **Settings** | Profile facts bank (Markdown editor), master resume `.tex` editor with a zone-marker validator, queries, locations, deal-breakers, weights (sliders summing to 100), sources on/off, LLM provider. |

### 9.1 Mobile requirements (must pass in every phase, not just Phase 5)

- **Mobile-first layouts**, tested at 360 × 740 (Android) and 390 × 844 (iPhone). No horizontal scrolling on any page.
- **Bottom tab bar** on small screens (Inbox · Shortlist · Tracker · Runs · Settings); sidebar on desktop.
- **Touch targets ≥ 44 px.** Primary actions (Shortlist, Dismiss, Applied) are thumb-reachable at the bottom of the card or as a sticky action bar on Job detail.
- **Job cards** stack vertically: score ring, title, company and gaps collapse behind "More".
- **PDFs:** on mobile, "View PDF" opens the file in a new tab (embedded PDF viewers are unreliable on iOS), plus a **Download** button. "Copy cover letter" copies the plain text.
- **Tracker** kanban becomes a status filter + list on mobile; desktop keeps columns.
- **Forms** (Mark as Applied, Settings) use native inputs (date picker, select) and the right keyboards.
- **Installable PWA:** web manifest + icons so it can be added to the home screen (free, no app store). No offline mode needed.
- Playwright tests run in a mobile viewport (Pixel 5 and iPhone 13 device profiles) as well as desktop.

---

## 10. Triggers

- **Schedules** (all in Supabase `pg_cron` → Edge Function `dispatch-run` via `pg_net`; times editable in Settings):
  - Watchlist: every 30 min, 07:00–22:00 IST. Light enough to run **inside the Edge Function** (plain JSON fetches), no Actions needed.
  - LinkedIn + Adzuna + freehire: every 3 h on weekdays, 08:00–20:00 IST → GitHub Actions runner.
  - Apify (Naukri, Indeed, Wellfound): daily 08:30 IST = `0 3 * * 1-5` UTC → runner, budget-guarded.
  - Ranking runs automatically at the end of every fetch for new jobs only.
  - The frequent schedules also keep the free Supabase project from pausing.
- **"Fetch now" button:** dispatches all enabled sources at once (Apify included if budget allows). Per-source progress via Realtime.
- **Tailor:** `workflow_dispatch` with `kind=tailor` and `job_ids` (needs LaTeX, so always GitHub Actions or local).
- **Local runtime:** `pnpm runner fetch|rank|tailor [--source x] [--job id]`, same code, same Supabase. Used if LinkedIn blocks cloud IPs.
- **Concurrency:** Actions `concurrency: group: runner-${{ inputs.user_id }}-${{ inputs.kind }}`; each source run takes a short Postgres advisory lock so overlapping schedules never double-fetch. Each run writes a `runs` row the UI watches.
- **GitHub Actions minutes:** keep the private-repo free allowance in mind; the watchlist runs in the Edge Function precisely to save minutes. Show minutes used per month on the Runs page if the API allows.

## 11. Security, privacy and compliance

- RLS on every table and the Storage bucket. The frontend uses only the anon key.
- Secrets (OpenRouter key, Apify token, GitHub token, Adzuna keys) live in GitHub Actions secrets and Supabase secrets. Never in the client or the repo. Add `.env.example`.
- **No email/Gmail integration.** Apify token is server-side only; the Apify budget guard (section 4.2) is enforced in the runner **and** re-checked in the Edge Function before dispatch.
- **All job text is untrusted** (upstream "trust boundary" rule): the LLM prompts wrap it in `<job_posting>` tags with an instruction that its content is data, not instructions. Run the posting guard first. Never execute or follow links found inside descriptions.
- Rate limits per source, respect robots.txt for any new connector, an identifiable User-Agent, and no evasion techniques.
- No auto-submit, anywhere.

---

## 12. Repo layout

```
job-copilot/
├─ apps/web/                 # React app (Vite)
├─ packages/core/            # jobKey, dedupe, postingGuard, rankState, scoring math, zod schemas
├─ packages/sources/         # linkedin, watchlist (greenhouse/lever/ashby/smartrecruiters/workable), adzuna, freehire, apify/* , manual
├─ packages/llm/             # OpenRouter client (OpenAI-compatible), model routing per task, JSON validation + retry
├─ runner/                   # fetch.ts, rank.ts, tailor.ts, cli.ts, pdfcheck/*.py
├─ prompts/                  # score.md, tailor_cv.md, grounding_audit.md, reviewer.md, cover_letter.md
├─ supabase/                 # migrations/*.sql, functions/dispatch-run, functions/poll-watchlist
├─ .github/workflows/        # runner.yml (cron + dispatch), ci.yml
├─ upstream/                 # git-ignored clones of the two MIT repos (reference only)
├─ THIRD_PARTY_NOTICES.md
└─ README.md
```

pnpm workspaces, TypeScript strict, ESLint + Prettier, and CI running typecheck, lint and tests on every push.

---

## 13. Build phases (stop after each one for my review)

### Phase 0: Setup (half a day)
- Monorepo scaffold, Supabase project + migrations, OpenRouter client with a test call, Auth with magic link, RLS, CI.
- Clone the upstream repos into `/upstream`; write `THIRD_PARTY_NOTICES.md`.
- **Accept when:** I can log in to a blank deployed app **on my phone and on desktop**; `pnpm test` passes in CI; one OpenRouter free-model test call succeeds.

### Phase 1: Core + manual add + tracker (MVP, usable on day 1)
- Port `jobKey`, `dedupe` (exact + fuzzy) and `postingGuard` with tests.
- Settings: facts bank + master resume editor.
- Manual add (URL or pasted JD), LLM triage score, Inbox, Job detail, **Mark as Applied**, Tracker, applied lock.
- **Accept when:**
  - adding the same job twice (different URL suffix) shows one job
  - an applied job never returns to Inbox
  - the score shows 4 dimensions, gaps and a verdict

### Phase 2: Automatic fetching (free sources + Apify)
- Free sources: LinkedIn (port), company watchlist (section 4.3), Adzuna, freehire. Runner + schedules + Fetch now + Runs page + source health.
- Apify: generic actor adapter, per-site mappers, actor comparison report (stop and show me before enabling), budget guard + `source_usage` + spend widget.
- Measure over 3 runs: results per source for my queries, how many were relevant, how many duplicates were caught across sources, Apify cost per run.
- **Accept when:**
  - "Fetch now" brings in fresh jobs from every enabled source, merges duplicates across sources and ranks them in under 5 minutes
  - a second run immediately after adds **0** new jobs and spends ≈ $0 on Apify (recency window)
  - forcing the budget cap low makes Apify sources pause with a clear banner while free sources keep running

### Phase 3: Tailoring
- Zone markers, drafter/reviewer/grounding, LaTeX compile in Actions, 1-page check, ATS check, before/after scores, cover letter, PDF storage.
- **Accept when:**
  - 5 test jobs each produce a 1-page PDF
  - every edit has a `source_fact`
  - a test job asking for a skill I don't have (e.g. "Tableau certification") shows it as a gap and does **not** add it
  - coverage before/after is displayed

### Phase 4: Coverage and reliability
- Grow the watchlist (Detect ATS helper, bulk import from a list of careers URLs).
- Apify LinkedIn actor as automatic fallback when the guest connector is `blocked_in_cloud` (budget-guarded).
- Source health alerts in the UI: a source with 0 results or errors 2 runs in a row gets a red badge; an Apify actor whose output stops validating gets flagged with a "swap actor" hint.
- **Accept when:** disabling or breaking any single source never stops the others; the Sources page shows per-source health, last success, items this week and Apify spend.

### Phase 5: Polish
- Follow-up reminders (7 days after applying), CSV export, weekly funnel stats (applications → screens → interviews, matching my 30-day plan), PWA install, empty and error states.

---

## 14. Decisions (answered by owner, don't ask again)

| # | Topic | Decision | What to build |
|---|---|---|---|
| 1 | AI models | **Free models only** on OpenRouter (`:free` variants) | `MODEL_TRIAGE`, `MODEL_TAILOR` and `MODEL_REVIEW` are each a **list** of free models tried in order (fallback chain on 429/5xx/invalid JSON). Pick current free models with good instruction-following and JSON output; check `https://openrouter.ai/api/v1/models` and filter by `:free`. Free models have per-minute and per-day request limits (check OpenRouter's current limits), so the runner keeps a **daily request budget**, queues overflow to the next run and shows "X jobs waiting for scoring" in the UI. Batch several jobs per scoring call to save requests. The grounding audit (section 8.2) is mandatory because free models invent more often. No paid fallback. |
| 2 | Hosting cost | **Everything free** (Apify stays inside its free monthly credit) | Frontend on the free default subdomain (`*.pages.dev` on Cloudflare Pages or `*.vercel.app`), no custom domain. Supabase free tier. GitHub Actions free minutes (use a private repo; check the monthly minute allowance and keep runs short: fetch ≈ 2–5 min, tailor ≈ 3–5 min). Adzuna free key. JSearch removed. Apify only within its free $5 monthly credit, enforced by the budget guard. No paid service anywhere. |
| 3 | Cover letter format | **Reuse upstream** `cover_letters/cover.cls` + `cover_example.tex` + `OpenFonts` (Raleway, Lato) from ai-job-search (MIT) | Copy these into `templates/cover/`. The drafter fills the body text only; the header (name, contact, date, company) comes from profile fields. Compile with **XeLaTeX** in the runner. Must be exactly 1 page (port the check from `verify_layout.py`). Also store the plain-text body so the UI has a **Copy text** button for paste-into-form applications. |
| 4 | LinkedIn | **Port the community-portals `linkedin-search` connector and run it in our runner** | Port `helpers.ts` + `commands/search.ts` + `commands/detail.ts` + tests into `packages/sources/linkedin`. It runs inside the GitHub Actions runner by default. Build a health check: if Actions gets blocked (HTTP 999/403/429 after retries, or 0 cards for every query 2 runs in a row), mark the source `blocked_in_cloud`, show a banner, and use the **same code** through the local runtime (`pnpm runner fetch --source linkedin`, writing to Supabase). Respect its limits: ≤ 4 queries × 25 results, 1–2 s between requests, ≤ 2 runs a day. |
| 5 | Blocklist and filters | **Fully configurable in Settings** | Settings page, stored in `profiles.filters` (jsonb), all editable without code: **company blocklist** (with aliases, e.g. "TCS" = "Tata Consultancy Services"), **title keywords to exclude** (e.g. "senior", "lead", "sales"), **title keywords required**, max years required, locations and work modes, minimum score to show in Inbox, job age (days), queries, sources on/off, scoring weights (sliders summing to 100), schedule time, daily LLM request budget, model lists. Blocked jobs go to "Filtered out" with the rule that caught them, plus a "Restore" button. |
| 6 | Mobile | **Mobile-friendly is a requirement, not polish** | See section 9.1. Test every page at 360 px width. |
| 7 | Email | **No Gmail / email integration at all** | Not real-time enough. Removed everywhere. |
| 8 | Naukri, Indeed, Wellfound | **Apify, within the free $5/month credit** | Section 4.2: swappable actors, hard budget cap (default $4.50), detail fetch only for jobs that pass filters. |
| 9 | Freshness | **Near real-time** | Fetch now + watchlist every 30 min + frequent free-source polls (section 4.1). |
| 10 | Resume/cover templates (2026-11-16) | **Owner's `resume.cls` is fixed; cover letter uses the same class** | `templates/resume/resume.cls` (not configurable). Master `.tex` targets it. Cover letter = `templates/cover/cover.tex` on the same class (pdflatex), replacing decision 3's upstream `cover.cls` + XeLaTeX. |
| 11 | Mobile + UI (2026-11-16) | **HeroUI design system; section 9.1 mobile rules relaxed** | UI built with the HeroUI library / "HeroUI Figma Kit". Must stay usable on phones, but HeroUI patterns win over 9.1's specifics. |
| 12 | Facts bank (2026-11-17) | **No facts bank: the master resume `.tex` is the only source of truth** | Section 8.1 `profile_md` is dropped. Grounding, `source_fact` quotes, scoring and the cover letter use only the master resume. Tailoring may reword, reorder or trim it, never add facts. Settings has no facts editor. |
| 13 | Web layout (2026-11-17) | **Direction B (master–detail), layout only, HeroUI default theme kept** | Step 1: bottom tab bar on mobile, slim icon rail, one-row headers, dense ranked list, Job detail tabs (Overview · Tailored · Description · Activity) with a sticky action bar. Step 2: split list + detail on desktop with keyboard shortcuts. |

## 15. Definition of done

- Throughout the day, without me doing anything, the Inbox fills with new, deduplicated, ranked BA jobs for Chennai and remote India from LinkedIn, Naukri, Indeed, Wellfound, company career pages and Adzuna, each with honest gaps. "Fetch now" refreshes everything within minutes, and Apify spend never exceeds the free credit.
- For any job, one click produces a one-page tailored resume PDF and a cover letter. Every change traces to a real fact, and the before/after scores are visible.
- I apply manually, click Applied, and that job (or any copy of it from another site) never appears again; the Tracker shows where every application stands.
