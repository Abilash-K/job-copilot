# Job Hunt Copilot

Personal job-hunt web app: fetch → dedupe → score → tailor resume and cover letter → track. You apply manually; the app never submits applications.
Full spec: [`docs/JOB_COPILOT_BUILD_PLAN.md`](docs/JOB_COPILOT_BUILD_PLAN.md). Built phase by phase (spec section 13).

## Layout

```
apps/web/          React 18 + Vite + Tailwind 4 + HeroUI v2 (HeroUI Figma Kit), Supabase email+password auth, PWA
packages/core/     jobKey + postingGuard (exact ports), dedupe, prefilter, triage scoring, coverage, pipeline
packages/sources/  JobSource contract (implementations in Phase 1–2)
packages/llm/      OpenRouter client: free-model fallback chains, JSON mode, Zod validation + one retry
runner/            CLI used by GitHub Actions and locally: `pnpm runner ping|models|fetch|rank|tailor`; LaTeX compile
templates/         resume.cls (fixed), cover letter template, example master resume
supabase/          migrations (schema + RLS + storage), Edge Functions; functions-src/ = shared TS bundled into them
prompts/           LLM prompts (score, tailor_cv, reviewer, grounding_audit, cover_letter); `pnpm gen:prompts` embeds them
design/heroui/     notes on the HeroUI theme / Figma kit used by the web app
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
