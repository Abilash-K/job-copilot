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

---

## 6. LinkedIn (backup for the guest connector)

This actor runs only when the free LinkedIn guest connector is blocked from GitHub Actions. Data collected 17 Nov 2026 with the same method as above: store search for "linkedin jobs" / "linkedin jobs scraper", actor details, default-build input schemas, 30-day public run stats. Profile, company, post and recruiter-finder actors were excluded, and so were actors that need LinkedIn cookies or a login. Every candidate below scrapes the public guest search. Prices are the FREE-tier event prices that apply to our account.

**Trial rules:** the same as above (`maxItems=10` in the input and as the run option, `maxTotalChargeUsd=0.10`, `timeout=180`, list mode). Query "business analyst", location "Chennai, Tamil Nadu, India", newest first. The posting window was the last 3 days where the actor allows it and 24 h otherwise.

**Trial spend:** usage was **$0.1415** before and **$0.1507** after, for 3 runs: **$0.0093** in total.

| Actor | List price /1k | Detail mode | Start fee | Users total / 30 d | Runs total | Success (30 d) | Last build | India / recency | Fields (list mode) | Trial: items / relevant / cost / duration / status |
|---|---|---|---|---|---|---|---|---|---|---|
| **valig/linkedin-jobs-scraper** ✅ | $0.40 | none needed: the **full description** comes in list mode | $0.001 | 42,295 / 9,199 | 1.86 M | 98.6 % | 27 Oct 2026 | free-text `location`; `datePosted` enum (24 h / week / month) plus `urlParam` passthrough, so **`f_TPR=r259200` (3 days) works** | id (numeric LinkedIn job id), url (canonical `in.linkedin.com/jobs/view/…-<id>`), title, companyName, location, postedDate ISO, contractType, experienceLevel, applicationsCount, description + descriptionHtml | 10 / **9** (8 BA plus 1 "Analyst L2"; the 10th was an Amex product-management role) / $0.0050 / 6 s / SUCCEEDED |
| blackfalcondata/linkedin-job-scraper | $0.27 | `enrichDetails` (one extra request per job) needed for the description | $0.0005 | 314 / 116 | 12.5k | 98.9 % | 14 Nov 2026 | free-text `location`, `country` field; `datePosted`: lastHour / last24h / last7d / last30d (no 3 days) | jobId (**a hash**; the LinkedIn id is in `linkedinJobId`), jobUrl, title, company, location, postedAt ISO, skills, `aiSummary` (title · company · location), **no description** | 10 / **9** (24 h window; the same jobs as valig) / $0.0035 / 4 s / SUCCEEDED |
| kaix/linkedin-jobs-scraper | **$0.06** | `fetchDetails` (+$0.01/1k) needed for the description | $0.00005 | 1,274 / 231 | 81k | **91.4 %** (2,022 time-outs in 30 days) | 6 Nov 2026 | free-text `location`; `datePostedSeconds` (any window) | jobId, jobUrl, title, company, location, postedDate (date only), about 80 keys that are mostly null in list mode | 10 / **3** (`sortBy:"recent"` filled the run with Verizon, Prodapt and Hitachi non-BA roles) / $0.0009 / 9 s / SUCCEEDED |
| curious_coder/linkedin-jobs-scraper (desk check) | $2.00 | `scrapeCompany` adds requests | $0.00005 (min. charge $0.001) | 182,336 / 13,770 | 4.9 M | 98.9 % | 7 Nov 2026 | free text or `geoId`; `datePosted`: past24Hours / pastWeek / pastMonth | – | not trialled: the most popular, but 5× valig's price for the same guest-search data |
| cheap_scraper/linkedin-job-scraper (desk check) | $0.70 | company enrichment optional | $0.005 | 57,634 / 4,789 | 627k | 98.6 % | 12 Nov 2026 | `locations[]`; `publishedAt` r86400 / r604800 / r2592000 | – | not trialled: costs more than valig and has a 5× start fee |
| bebity/linkedin-jobs-scraper (desk check) | $1.50 | +$1.00 per 1k for a premium company profile (on by default) | $0.00005 | 49,520 / 4,513 | 4.4 M | 97.0 % | 6 Nov 2026 | `locations[]`; `publishedAt` enum | – | not trialled: expensive, and its company profile is billed by default |

**Pick: `valig/linkedin-jobs-scraper`.** It is the only cheap candidate that returns the **full job description in list mode**, so the pre-filter and scorer get the same input as from the guest connector, with no detail-mode surcharge. It had the best relevance in the trial (9/10 Chennai analyst roles, all posted 16–17 Nov), the second-largest user base (9.2k users in the last 30 days) and 98.6 % success. Its `id` is the numeric LinkedIn job id and its URL is the canonical `/jobs/view/` URL. That should dedupe directly against jobs from the guest connector.

- blackfalcondata is 30 % cheaper per item, but it has no description without `enrichDetails`, it has no 3-day window, and its `jobId` is a content hash, which would break dedupe by LinkedIn id. It is the runner-up if valig breaks: point the mapper's id at `linkedinJobId`.
- kaix is almost free, but its "recent" mode returned mostly off-topic roles and it has the worst reliability (91 %).

```json
{
  "actorId": "valig/linkedin-jobs-scraper",
  "input": {
    "keywords": "{{query}}",
    "location": "{{location}}",
    "urlParam": [{ "key": "f_TPR", "value": "r259200" }],
    "limit": "{{maxItems}}"
  },
  "maxItems": 25,
  "pricePer1000": 0.4,
  "startFeeUsd": 0.001,
  "detailMode": false
}
```

`datePosted` only offers 24 h, a week or a month. The 3-day window therefore goes through `urlParam` as LinkedIn's own `f_TPR` parameter, in seconds. The trial confirmed that the actor applies it. The window is fixed at 3 days because `renderInput` turns a lone `"{{days}}"` into a number and can't convert days into `r<seconds>`. As with Indeed, this covers Monday runs, and dedupe handles the overlap. If a 24 h window is enough, replace `urlParam` with `"datePosted": "r86400"`.

**Mapper:** `mapApifyItem("linkedin", item)` maps all 10 valig trial items to a valid RawJob without any new aliases: `url`, `title`, `companyName`, `location`, `postedDate`, `description`, `id` → `sourceJobId`, and `contractType` → `employmentType`. The blackfalcondata and kaix items also map 10/10, but neither has a description. Two caveats:

- valig's `workType` is the **industry** (e.g. "IT Services and IT Consulting"), not the work mode. It is correctly not aliased, so work mode falls back to the location and title heuristic.
- valig's plain-text `description` joins HTML blocks without whitespace (e.g. "Key Responsibilities:1. Stakeholder…"). This is fine for keyword matching. `descriptionHtml` is there if cleaner text is needed.

The fixture is `packages/sources/src/apify/__fixtures__/linkedin-valig.json`: 3 items, descriptions trimmed to 600 characters, recruiter fields blanked.

**Per-run cost** (25 items at most): **worst $0.011** (25 × $0.0004 + $0.001). **Typical about $0.007** (about 15 items). The main query hit the 10-item trial cap easily, so expect close to the worst case for "business analyst" in Chennai.

If the guest connector were blocked on *every* run, the backup would add 4 q × Chennai × 22 = 88 runs, about **$0.97 worst** a month. On top of Plan B's $4.07 worst case, that would exceed the $4.50 cap. At typical yield it is $1.70 + about $0.62, roughly $2.30, which fits. Since it is a fallback, keep it to Chennai only (not × 2 locations). The budget guard already skips runs once the cap would be crossed.
