# Third-party notices

This project ports logic, prompts and templates from two MIT-licensed repositories.
They are cloned into `upstream/` (git-ignored) as reference only. Full license texts: `licenses/`.

| Project                                                                     | Commit used | License | Copyright                                                                |
| --------------------------------------------------------------------------- | ----------- | ------- | ------------------------------------------------------------------------ |
| [ai-job-search](https://github.com/ai-job-search-dev/ai-job-search)         | `745e677`   | MIT     | Copyright (c) 2026 Mads Lorentzen                                        |
| [community-portals](https://github.com/ai-job-search-dev/community-portals) | `b92043a`   | MIT     | Copyright (c) 2026 Mads Lorentzen and the community-portals contributors |

Ported so far:

- `tools/job_key.py` → `packages/core/src/jobKey.ts` (byte-identical; differential fixtures from the Python module)
- `tools/posting_guard.py` → `packages/core/src/postingGuard.ts` (differential fixtures from the Python module)
- `tools/scrape_state.py` `identity`/`select` + `rank_state.py` `norm` → `packages/core/src/dedupe.ts`
- `.claude/skills/job-application-assistant/04-job-evaluation.md` + `.claude/commands/rank.md` → `prompts/score.md`, `packages/core/src/triage.ts`

Still to port in later phases: `job_key.py`, `scrape_state.py`, `rank_state.py`,
`posting_guard.py`, `verify_pdf.py`, `verify_layout.py`, the job-evaluation rubric and `rank.md`/`apply.md`
flows, `cover_letters/cover.cls` + OpenFonts, and the `linkedin-search` / `freehire-search` portal CLIs.

UI visual design is based on the Figma community file "Mobile Apps – Prototyping Kit" (tokens and icons in `design/figma/`).
