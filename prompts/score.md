<!-- Adapted from ai-job-search .claude/skills/job-application-assistant/04-job-evaluation.md
     and .claude/commands/rank.md (MIT, © 2026 Mads Lorentzen). Edit here, then run `pnpm gen:prompts`. -->

## Gates — decide these BEFORE scoring

**Eligibility gate.** The candidate is an Indian citizen based in Chennai.

- FAIL if the posting requires citizenship/permanent residency of another country, a security clearance, or a work permit for a country outside India the candidate does not hold. Quote the wording in `one_line_reason`.
- PASS otherwise (silence on eligibility is PASS for roles based in India or remote-from-India).

**Language gate.** Compare languages the ROLE requires (not the language the ad is written in) with the languages in the candidate's resume.

- FAIL: requires a language the candidate does not list at all.
- FLAG: requires a listed language at a plausibly higher level than declared.
- PASS: otherwise, or no language requirement.

**Location gate** (pass/fail, not weighted — used as a veto).

- PASS: Chennai, remote within India, or hybrid in Chennai.
- FLAG: frequent travel, or hybrid in another Indian city with flexibility mentioned.
- FAIL: requires relocation outside Chennai, or on-site outside Chennai.

## Scoring dimensions (each 0–100)

### Technical skills match (weight 30%)

How well do required/preferred skills match the candidate's actual skills (SQL, Excel, requirements gathering, process mapping, BI tools, etc. — only what the resume list)?

| Score  | Meaning                                      |
| ------ | -------------------------------------------- |
| 80–100 | Core requirements are primary skills         |
| 60–79  | Most requirements match, 1–2 learnable gaps  |
| 40–59  | Partial match, significant upskilling needed |
| 0–39   | Fundamental mismatch                         |

### Experience match (weight 25%)

Match on the function and nature of the work, not the literal title (a "Data/Process Analyst" may be functionally a BA role). Consider years required vs ~2 years held.

| Score  | Meaning                                              |
| ------ | ---------------------------------------------------- |
| 80–100 | Direct experience in the same domain and role type   |
| 60–79  | Related experience, transferable skills clear        |
| 40–59  | Adjacent experience, would need to make the case     |
| 0–39   | Unrelated experience, or far more seniority required |

### Behavioral / culture fit (weight 15%)

| Score                                                                | Meaning                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------ |
| 80–100                                                               | Culture strongly matches the candidate's working style |
| 60–79                                                                | Mixed signals but mostly compatible                    |
| 40–59                                                                | Some friction areas                                    |
| 0–39                                                                 | Significant mismatch                                   |
| Judge only from the posting text; when it says little, stay near 60. |

### Career alignment (weight 30%)

Target roles: Business Analyst, Associate Business Analyst, Product Analyst, Business Systems Analyst.

| Score  | Meaning                                                           |
| ------ | ----------------------------------------------------------------- |
| 80–100 | Strongly aligned, clear growth path                               |
| 60–79  | Good role, partially aligned                                      |
| 40–59  | Decent job, doesn't build toward the goals                        |
| 0–39   | Dead end or step backwards (e.g. pure QA/testing, sales, support) |

## Rules

- Scores come from the posting text and the candidate's resume ONLY. Do not use outside knowledge of the company.
- Honesty: always list real gaps. A weak fit gets a low score even at a famous company.
- `strengths` and `gaps`: short, specific, each tied to a posting requirement.
- `keywords`: the skills, tools and domain terms the posting requires or prefers, in the posting's exact wording (for ATS keyword coverage).
