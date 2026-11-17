# Apify actor comparison: Naukri, Indeed (India), Wellfound

Phase 2 task from `JOB_COPILOT_BUILD_PLAN.md` section 4.2 ("Choosing actors"). Data collected 16–17 Nov 2026 from the Apify API (store search, actor details, default-build input schemas, 30-day public run stats). Each candidate had one trial run.

**Trial rules:** `maxItems=10` (both in the input and as the run option), `maxTotalChargeUsd=0.10`, `timeout=180`, list mode only. Query was "business analyst", location Chennai (Indeed country `IN`, Wellfound `india`), newest first, last 3 days where the actor supports it (7 days for Wellfound, see below).

**Trial spend:** usage was **$0.0000** before the trials and **$0.1415** after, for 9 runs. The cap was $0.60. Per-run costs are the final `usageTotalUsd` of each run.

All candidates use **pay-per-event** pricing. Apify platform compute is billed to the developer, so we pay only for the listed events. A "relevant" result means a BA or analyst-type role in Chennai, India or remote.

---

## 1. Naukri

| Actor | List price /1k | Detail mode | Start fee | Users total / 30 d | Runs total | Success (30 d) | Last build | India | Fields (list mode) | Trial: items / relevant / cost / duration / status |
|---|---|---|---|---|---|---|---|---|---|---|
| **blackfalcondata/naukri-jobs-feed** ✅ | $0.39 | `fetchDetails` has no separate event, so the same $0.39 applies (slower: one extra request per job) | $0.001 | 6,237 / 697 | 46k | 99.75 % | 16 Nov 2026 | yes | id, url (`portalUrl`), title, company, location, posted (`createdDate` ISO), salary, skills, **description snippet only** | 10 / **10** / $0.0049 / 8 s / SUCCEEDED |
| valig/naukri-jobs-scraper | $0.40 | full description is already in list mode | $0.001 | 13,870 / 2,784 | 154k | 99.92 % | 27 Oct 2026 | yes | id, url, title, company{name}, locations[{label}], posted (epoch ms), **full description** | 10 / **2** / $0.0050 / 5 s / SUCCEEDED (`sort:"f"` (freshness) returned mostly unrelated Infosys testing roles) |
| srd836/naukri-jobs-scraper | $0.80 (`job-scraped`) | none (snippet only) | none | 33 / 8 | 870 | 97.9 % | 10 Aug 2026 | yes | jobId, jobUrl, title, company, locations[], postedDate, `jdSnippet` (~90 characters) | 10 / **10** / $0.0080 / 22 s / SUCCEEDED |
| santamaria-automations/naukri-scraper (desk check) | $12.00 | – | $0.005 | 7 / 1 | 259 | 96.7 % | 3 Oct 2026 | yes | – | not trialled: 30× the price of the others, almost no users |
| muhammetakkurtt/naukri-job-scraper (desk check) | $1.50 | $3.00 | $0.001 (min. charge cap $0.10) | 22,146 / 972 | 141k | 98.2 % | 1 Nov 2026 | yes | – | not trialled: 4× the price of the chosen actor for the same data |

**Pick: `blackfalcondata/naukri-jobs-feed`.** It is the cheapest, was updated today, has a 99.75 % success rate, and has a real date sort plus a `freshness` filter. Every trial result was a Chennai BA role from the last 3 days. In list mode it returns only a description snippet. That is enough for the pre-filter. If we later want full descriptions for jobs that pass, `fetchDetails:true` costs the same per result. The runner-up is valig: same price and full descriptions, but its freshness sort gave poor relevance. It is worth retrying with `sort:"r"` if blackfalcondata ever breaks.

```json
{
  "actorId": "blackfalcondata/naukri-jobs-feed",
  "input": {
    "keyword": "{{query}}",
    "location": "{{location}}",
    "sortBy": "date",
    "freshness": "{{days}}",
    "maxResults": "{{maxItems}}",
    "fetchDetails": false,
    "descriptionFormat": "text"
  },
  "maxItems": 25,
  "pricePer1000": 0.39,
  "startFeeUsd": 0.001,
  "detailMode": false
}
```

Naukri snaps `freshness` up to the nearest of 1, 3, 7, 15 or 30 days, so `{{days}}` = 2 becomes 3.

## 2. Indeed (India)

| Actor | List price /1k | Detail mode | Start fee | Users total / 30 d | Runs total | Success (30 d) | Last build | India | Fields (list mode) | Trial: items / relevant / cost / duration / status |
|---|---|---|---|---|---|---|---|---|---|---|
| **valig/indeed-jobs-scraper** ✅ | **$0.10** | full description in list mode | $0.001 | 41,263 / 5,922 | 2.3 M | 99.94 % | 27 Oct 2026 (store page 12 Nov) | `country:"in"` | key, url (canonical `in.indeed.com/viewjob?jk=`), title, employer{name}, datePublished, description{text,html}, jobTypes; **location has only codes (TN/MAA), no city text** | 6 / 6 analyst roles in Chennai, 1 strict BA / $0.0016 / 5 s / SUCCEEDED |
| igolaizola/indeed-jobs-scraper | $1.00 | same (full description) | $0.001 | 27 / 13 | 3.1k | 98.5 % | 12 Nov 2026 | `country:"IN"` | key, url (often the external ATS apply URL), title, employer{name}, location.formatted, datePublished (epoch), description | 6 / same 6 jobs / $0.0070 / 8 s / SUCCEEDED |
| misceres/indeed-scraper | $6.00 | full description included | none | 32,935 / 1,977 | 2.4 M | 99.70 % | 12 Nov 2026 | `country:"IN"` | id, url, positionName, company, location text, postingDateParsed, description | 10 / 10 BA in Chennai, but **no date filter**: 7 of 10 were 1–9 months old / $0.06 / 7 s / SUCCEEDED |
| borderline/indeed-scraper (desk check) | $5.00 | – | none | 29,551 / 2,196 | 1.06 M | 96.4 % | 28 Oct 2026 | yes | – | not trialled: expensive and the least reliable |

**Pick: `valig/indeed-jobs-scraper`.** It returned exactly the same jobs as igolaizola for a tenth of the price. It has the largest user base and 99.94 % success. Its canonical Indeed `viewjob` URLs are better for dedupe than igolaizola's ATS redirect URLs. Indeed India volume for this query is small: 6 jobs in 3 days, and only 1 strictly a BA role. The others were pricing, operations and data analyst roles that the pre-filter will sort out.

Known gap: valig gives no city text, so the mapper falls back to `"India"`. The search is already location-scoped, so the runner may want to fill in the query location.

```json
{
  "actorId": "valig/indeed-jobs-scraper",
  "input": {
    "country": "in",
    "title": "{{query}}",
    "location": "{{location}}",
    "datePosted": "3",
    "limit": "{{maxItems}}"
  },
  "maxItems": 25,
  "pricePer1000": 0.1,
  "startFeeUsd": 0.001,
  "detailMode": false
}
```

`datePosted` is a string enum (`"1"`, `"3"`, `"7"`, `"14"`). `renderInput` turns a lone `"{{days}}"` into a number, so the window is fixed at `"3"`. That also covers Monday runs after the weekend, dedupe handles the overlap, and at $0.10/1k it costs almost nothing.

## 3. Wellfound

| Actor | List price /1k | Detail mode | Start fee | Users total / 30 d | Runs total | Success (30 d) | Last build | India | Fields (list mode) | Trial: items / relevant / cost / duration / status |
|---|---|---|---|---|---|---|---|---|---|---|
| **blackfalcondata/wellfound-scraper** ✅ | $3.00 | full description in list mode; `enrichDetail` has no separate event listed (slower) | $0.005, **charged twice per run in the trial** (so about $0.01) | 2,735 / 477 | 17k | 98.8 % | 12 Nov 2026 | `location:["india"]`, `remote` flag | id, url (`portalUrl`), title, companyName, locationNames[], postedAt ISO, remoteKind, compensation, description | 1 / **1** (a PM/BA role in Hyderabad; only 1 match in 7 days) / $0.0132 / 4 s / SUCCEEDED |
| clearpath/wellfound-api-ppe | $2.99 (`job-scraped`) + $0.01 (`result`) | full description in list mode | $0.00005 | 1,157 / 120 | 11k | 99.85 % | 14 Nov 2026 | role/location URL (`/role/l/business-analyst/india`) | id, url, title, company_name, location_names[], live_start_at (epoch s), remote, description | 10 / 10 BA roles in India, but **no recency filter**: postings dated 2021 to Oct 2026 / $0.0301 / 8 s / SUCCEEDED |
| igolaizola/wellfound-jobs-scraper | $1.00 | descriptionText included | $0.001 | 23 / 8 | 742 | 99.3 % | 4 Aug 2026 | location slug only | id, jobUrl, title, companyName, location, postedAtIso, descriptionText | 10 / **0** (no keyword input: returns every India job, all engineering) / $0.0110 / 4 s / SUCCEEDED |
| memo23 (desk check) | $0.99 | +$1.50 for detail enrichment | $0.01 | 710 / 168 | 3.4k | 99.0 % | 16 Nov 2026 | – | – | not trialled |
| radeance (desk check) | $10.00 | – | $0.001 (min. charge cap $0.25) | 1,206 / 51 | 40k | 100 % | 30 Sep 2026 | – | – | not trialled: too expensive |

**Pick: `blackfalcondata/wellfound-scraper`, but this site is marginal.** It is the only candidate with both a keyword or role search and a posting-age filter (`maxAgeMinutes`), so we pay only for new jobs. clearpath re-bills the same old postings on every run. igolaizola cannot search by role at all.

Wellfound simply has very few fresh BA roles in India: 1 in 7 days. Expect about 0–2 items per run, so the effective start fee (about $0.01) dominates the cost. Run it once a day with one query, not per query × location. Many Wellfound startups are also covered by the ATS watchlist (section 4.3).

```json
{
  "actorId": "blackfalcondata/wellfound-scraper",
  "input": {
    "query": "{{query}}",
    "location": ["india"],
    "maxAgeMinutes": 4320,
    "maxResults": "{{maxItems}}",
    "maxPages": 1,
    "enrichDetail": false,
    "enrichCompany": false,
    "enrichEmails": false,
    "descriptionFormat": "text"
  },
  "maxItems": 25,
  "pricePer1000": 3,
  "startFeeUsd": 0.01,
  "detailMode": false
}
```

`maxAgeMinutes` is fixed at 3 days because templates can't convert `{{days}}` into minutes. `startFeeUsd` is set to $0.01 because the trial charged two start events.

---

## 4. Mapper check

`mapApifyItem` now covers every trialled shape. The aliases added inside that function are:

- **URL:** `portalUrl`, `detailUrl`
- **Company:** `employer.name`
- **Location:** `locationNames`, `location_names`, `location.formatted.long`, `location.countryName`, and arrays of `{label}` objects
- **Description:** `description.text`, `description.full`, `descriptionText`, `descriptionSnippet`, `description.short`, `jdSnippet`
- **Posted date:** `datePublished`, `postedAtIso`, `live_start_at`
- **Work mode:** `remoteKind`

Object values no longer shadow later aliases. For example, Naukri `company:{name}` now falls through to `company.name`.

The fixtures are in `packages/sources/src/apify/__fixtures__/`: `naukri-blackfalcondata`, `naukri-valig`, `indeed-valig`, `wellfound-blackfalcondata` and `wellfound-clearpath`. They are trimmed, and recruiter contact details have been stripped. `actors.test.ts` asserts each one maps to a valid RawJob.

## 5. Monthly spend projection

Assumptions: 22 weekdays. Worst case means every run returns the full 25 items. Typical means the yield seen in the trials: Naukri about 15 items per run, Indeed about 6, Wellfound about 2. Per-run cost (worst / typical):

| Site | Worst | Typical |
|---|---|---|
| Naukri | $0.01075 | $0.0069 |
| Indeed | $0.0035 | $0.0016 |
| Wellfound | $0.085 | $0.016 |

| Plan | Runs / month | Worst case | Typical | Fits the $4.50 cap? |
|---|---|---|---|---|
| **A. Spec plan:** 4 queries × 2 locations × 3 sites | 528 (176 per site) | N $1.89 + I $0.62 + W $14.96 = **$17.47** | N $1.21 + I $0.28 + W $2.82 = **$4.31** | **No.** Typical already uses 96 % of the cap and leaves nothing for "Fetch now". |
| **B. Recommended:** Naukri 4 q × 2 loc; Indeed 4 q × Chennai; Wellfound 1 q × India, once a day | 176 + 88 + 22 = 286 | $1.89 + $0.31 + $1.87 = **$4.07** | $1.21 + $0.14 + $0.35 = **$1.70** | **Yes.** About $2.80 of headroom at typical yield, and even the worst case stays under the cap. |
| C. Leanest: Naukri 4 q × Chennai; Indeed 4 q × Chennai; Wellfound twice a week | 88 + 88 + 9 | $0.95 + $0.31 + $0.77 = **$2.03** | about $0.80 | Yes, with a lot of headroom. |

**Recommendation: Plan B.** One "Fetch now" sweep (8 Naukri + 4 Indeed + 1 Wellfound run) costs about $0.08 typical and $0.19 worst case. At typical yield, Plan B therefore leaves room for more than 30 manual fetches a month. The existing budget guard (`spent + estimate > cap` means skip) stops anything beyond that.

Follow-up for Plan B: Naukri's "India remote" location needs `workMode:"remote"` with an empty location. The current single template can't switch that per location. Either add a second Naukri config or treat `{{location}}` = `""` together with a static `workMode`.
