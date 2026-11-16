# Job Hunt Copilot

Personal job-hunt web app: fetch → dedupe → score → tailor resume and cover letter → track. You apply manually; the app never submits applications.
Full spec: [`docs/JOB_COPILOT_BUILD_PLAN.md`](docs/JOB_COPILOT_BUILD_PLAN.md). Built phase by phase (spec section 13).

## Layout

```
apps/web/          React 18 + Vite + Tailwind 4 (design tokens from the Figma kit), Supabase magic-link auth, PWA
packages/core/     jobKey + postingGuard (exact ports), dedupe, prefilter, triage scoring, coverage, pipeline
packages/sources/  JobSource contract (implementations in Phase 1–2)
packages/llm/      OpenRouter client: free-model fallback chains, JSON mode, Zod validation + one retry
runner/            CLI used by GitHub Actions and locally: `pnpm runner ping|models|fetch|rank|tailor`
supabase/          migrations (schema + RLS + storage), Edge Functions; functions-src/ = shared TS bundled into them
prompts/           LLM prompts (score.md); `pnpm gen:prompts` embeds them
design/figma/      local snapshot of Figma tokens/icons/components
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
2. Auth → URL configuration: add your local URL and your Pages/Vercel URL as redirect URLs.
3. After your first login, turn off "Allow new users to sign up" (it's a personal app).
4. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` (and in the hosting provider's env).

**Edge Function `jobs`** (manual add + scoring; Phase 1):

```sh
pnpm build:functions                                   # bundles shared TS into supabase/functions/jobs/handler.js
supabase secrets set OPENROUTER_API_KEY=… MODEL_TRIAGE=… OPENROUTER_APP_URL=https://<your-app>.pages.dev
supabase functions deploy jobs
```

**OpenRouter**: set `OPENROUTER_API_KEY`, then `pnpm runner models` to list current `:free` models, choose some, set `MODEL_TRIAGE` (and `_TAILOR`, `_REVIEW`), then `pnpm llm:ping`.

**Deploy the frontend** (static): Cloudflare Pages or Vercel, root `apps/web`, build `pnpm build`, output `apps/web/dist`. SPA fallbacks (`_redirects`, `vercel.json`) are included.

## Checks

```sh
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm test:e2e                 # Playwright: Pixel 5, iPhone 13, desktop (mocked backend)
deno run --allow-read scripts/deno-smoke.ts "file://$PWD/supabase/functions/jobs/handler.js"
```

## Credits

Ports logic from [ai-job-search](https://github.com/ai-job-search-dev/ai-job-search) and
[community-portals](https://github.com/ai-job-search-dev/community-portals) (MIT, © Mads Lorentzen and contributors).
See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
