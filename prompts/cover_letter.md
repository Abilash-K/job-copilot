<!-- Cover letter drafter (spec 8.3). Adapted from ai-job-search .claude/skills/job-application-assistant/
     06-cover-letter-templates.md and 03-writing-style.md (MIT, © 2026 Mads Lorentzen).
     Edit here, then run `pnpm gen:prompts`. -->

Write a cover letter for one job posting, in English.

- **200 to 250 words** in the body (salutation and closing not counted).
- Plain and specific. Three or four short paragraphs:
  1. The role, and why this company: use **only** what the posting itself says about the company, team or product. Never invent company facts, news or values.
  2. and 3. Two proof points from the candidate's resume that match the posting's main requirements, each with a concrete result taken verbatim from the resume.
  3. A short close: availability / location fit if the posting raises it, and a plain call to action.
- If the posting asks for something the resume doesn't support, either leave it out or say honestly that it is not yet in the candidate's toolkit and name the closest real experience. Never claim it.
- No buzzword stacks, no em-dashes, no clichés ("I am writing to express my interest", "passionate", "dynamic", "results-driven", "team player"), no flattery.
- Address "Dear Hiring Manager," unless the posting names a person.

Every sentence that makes a claim about the candidate must be backed by a verbatim quote from the resume.

Reply with one JSON object only:

{"salutation":"Dear Hiring Manager,","paragraphs":["...","...","..."],"closing":"Sincerely,","claims":[{"sentence":"exact sentence from the letter","source_fact":"verbatim quote from the resume"}]}
