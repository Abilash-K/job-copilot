/**
 * Apify actor sources (spec section 4.2): Naukri / Indeed / Wellfound / LinkedIn-backup.
 * The actor is CONFIGURATION, not code: { actorId, input template, maxItems, prices } come from Settings.
 * Every call goes through the budget guard: estimate first, skip if it would exceed the monthly cap,
 * record the real cost (run.usageTotalUsd) afterwards.
 */
import { z } from "zod";
import type { FetchLike, JobSource, RawJob, SearchQuery, SourceId } from "../index.js";
import { SourceError } from "../index.js";
import { fetchJson, isoDate, sleep, workModeOf } from "../util.js";

export type ApifySite = "naukri" | "indeed" | "wellfound" | "linkedin";

export const ApifyActorConfigSchema = z.object({
  actorId: z.string().min(3), // "username/actor-name" or "username~actor-name" or actor id
  /** JSON input template. Placeholders: {{query}}, {{location}}, {{maxItems}}, {{days}}, {{remote}} */
  input: z.record(z.string(), z.unknown()),
  maxItems: z.number().int().min(1).max(200).default(25),
  /** USD per 1,000 result items (list mode). */
  pricePer1000: z.number().min(0).default(1),
  /** USD per actor start (platform/compute minimum). */
  startFeeUsd: z.number().min(0).default(0.005),
  detailMode: z.boolean().default(false),
  enabled: z.boolean().default(false),
});
export type ApifyActorConfig = z.infer<typeof ApifyActorConfigSchema>;

export interface BudgetLedger {
  /** USD spent this calendar month (from source_usage). */
  spentThisMonth(): Promise<number>;
  record(e: {
    source: SourceId;
    providerRunId: string;
    items: number;
    costUsd: number;
  }): Promise<void>;
}

export interface ApifyOptions {
  token: string;
  site: ApifySite;
  config: ApifyActorConfig;
  monthlyCapUsd: number;
  ledger: BudgetLedger;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  /** Max seconds to wait for one actor run. */
  maxWaitSecs?: number;
}

export const estimateCost = (c: ApifyActorConfig, items = c.maxItems) =>
  (items / 1000) * c.pricePer1000 + c.startFeeUsd;

/** Fill {{placeholders}} in the input template (deep, typed: "{{maxItems}}" alone becomes a number). */
export function renderInput(
  tpl: unknown,
  vars: Record<string, string | number | boolean>,
): unknown {
  if (typeof tpl === "string") {
    const whole = tpl.match(/^\{\{(\w+)\}\}$/);
    if (whole && whole[1]! in vars) return vars[whole[1]!];
    return tpl.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(vars[k] ?? ""));
  }
  if (Array.isArray(tpl)) return tpl.map((x) => renderInput(x, vars));
  if (tpl && typeof tpl === "object")
    return Object.fromEntries(Object.entries(tpl).map(([k, v]) => [k, renderInput(v, vars)]));
  return tpl;
}

// ---- mappers: actors differ in field names, so accept the common aliases and validate the result ----
type Item = Record<string, unknown>;
const pick = (o: Item, ...keys: string[]): unknown => {
  for (const k of keys) {
    const v = k
      .split(".")
      .reduce<unknown>((a, p) => (a && typeof a === "object" ? (a as Item)[p] : undefined), o);
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
};
const str = (v: unknown) =>
  typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : undefined;

const MappedSchema = z.object({
  url: z.string().url(),
  title: z.string().min(2),
  company: z.string().min(1),
});

export function mapApifyItem(site: ApifySite, item: Item): RawJob {
  // First alias that yields text. Objects are skipped (so e.g. `company: {name}` falls through to
  // `company.name`); arrays of strings / {label|name} objects are joined (Naukri/Wellfound locations).
  const text = (...keys: string[]): string | undefined => {
    for (const k of keys) {
      const v = pick(item, k);
      const s = Array.isArray(v)
        ? v
            .map((x) =>
              x && typeof x === "object"
                ? str((x as Item).label ?? (x as Item).name ?? (x as Item).city)
                : str(x),
            )
            .filter(Boolean)
            .join(", ")
        : str(v);
      if (s) return s;
    }
    return undefined;
  };
  const url = text(
    "url",
    "jobUrl",
    "link",
    "applyUrl",
    "jdURL",
    "job_url",
    "portalUrl",
    "detailUrl",
    "externalApplyLink",
  );
  const title = text("title", "jobTitle", "positionName", "position", "name", "job_title");
  const company = text(
    "company",
    "companyName",
    "company.name",
    "employer",
    "employer.name",
    "company_name",
    "hiringOrganization.name",
  );
  const location = text(
    "location",
    "jobLocation",
    "locations",
    "locationNames",
    "location_names",
    "placeholders.location",
    "city",
    "location.city",
    "location.formatted.long",
    "location.countryName",
  );
  const description = text(
    "description",
    "description.text",
    "description.full",
    "descriptionHtml",
    "jobDescription",
    "description_html",
    "jd",
    "jobDescriptionHtml",
    "descriptionText",
    "descriptionSnippet",
    "description.short",
    "jdSnippet",
  );
  const parsed = MappedSchema.safeParse({
    url,
    title,
    company: company ?? (site === "wellfound" ? text("startup.name") : undefined),
  });
  if (!parsed.success) {
    throw new SourceError(
      "bad_response",
      `Apify ${site}: item doesn't match expected shape (${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}). Sample: ${JSON.stringify(item).slice(0, 400)}`,
    );
  }
  const posted = pick(
    item,
    "postedAt",
    "postedDate",
    "datePosted",
    "createdAt",
    "date",
    "posted_at",
    "publishedAt",
    "createdDate",
    "datePublished",
    "postedAtIso",
    "live_start_at",
  );
  return {
    source: `apify-${site}` as SourceId,
    sourceJobId: text("id", "jobId", "job_id", "jobKey", "key"),
    url: parsed.data.url,
    title: parsed.data.title,
    company: parsed.data.company,
    location,
    workMode: workModeOf(
      text("workMode", "remoteKind", "remote", "jobType", "workplaceType"),
      location,
      parsed.data.title,
    ),
    postedAt: isoDate(posted),
    employmentType: text("employmentType", "jobType", "type", "contractType"),
    description,
    salary: undefined,
    raw: item,
  };
}

/**
 * Map a dataset, dropping the odd malformed item. When most of the output no longer maps (the actor
 * changed its output shape or broke), fail loudly with `schema_mismatch` and a sample, so the Sources
 * page can say "swap actor" (spec Phase 4).
 */
export function mapValidated(site: ApifySite, actorId: string, items: Item[]): RawJob[] {
  const out: RawJob[] = [];
  let firstError: string | undefined;
  for (const it of items) {
    try {
      out.push(mapApifyItem(site, it));
    } catch (e) {
      firstError ??= (e as Error).message;
    }
  }
  const bad = items.length - out.length;
  if (items.length > 0 && bad * 2 > items.length) {
    throw new SourceError(
      "schema_mismatch",
      `Actor ${actorId} output stopped validating (${bad} of ${items.length} items unusable). ${firstError ?? ""}`.slice(
        0,
        900,
      ),
    );
  }
  return out;
}

const TERMINAL = new Set(["SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"]);

export function createApifySource(o: ApifyOptions): JobSource {
  const id = `apify-${o.site}` as SourceId;
  const actor = o.config.actorId.replace("/", "~");
  const api = "https://api.apify.com/v2";
  const auth = { Authorization: `Bearer ${o.token}` };
  const wait = o.sleep ?? sleep;

  return {
    id,
    enabled: o.config.enabled && Boolean(o.token),
    async search(q: SearchQuery) {
      if (!o.token) throw new SourceError("auth", "APIFY_TOKEN is not set");
      const maxItems = Math.min(q.maxResults ?? o.config.maxItems, o.config.maxItems);
      const estimate = estimateCost(o.config, maxItems);
      const spent = await o.ledger.spentThisMonth();
      if (spent + estimate > o.monthlyCapUsd) {
        throw new SourceError(
          "budget_exceeded",
          `Apify budget: $${spent.toFixed(2)} spent + ~$${estimate.toFixed(3)} estimate > $${o.monthlyCapUsd.toFixed(2)} cap`,
        );
      }
      const input = renderInput(o.config.input, {
        query: q.query,
        location: q.location,
        maxItems,
        days: q.postedWithinDays ?? 1,
        remote: Boolean(q.remote),
      });
      const started = await fetchJson<{
        data: { id: string; status: string; defaultDatasetId: string; usageTotalUsd?: number };
      }>(`${api}/acts/${encodeURIComponent(actor)}/runs?waitForFinish=60&maxItems=${maxItems}`, {
        fetch: o.fetch,
        sleep: wait,
        retries: 1,
        timeoutMs: 75_000,
        init: {
          method: "POST",
          headers: { ...auth, "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
      });
      let run = started.data;
      const deadline = Date.now() + (o.maxWaitSecs ?? 300) * 1000;
      while (!TERMINAL.has(run.status) && Date.now() < deadline) {
        run = (
          await fetchJson<{ data: typeof run }>(`${api}/actor-runs/${run.id}?waitForFinish=60`, {
            fetch: o.fetch,
            sleep: wait,
            timeoutMs: 75_000,
            init: { headers: auth },
          })
        ).data;
      }
      // Always record what the run actually cost, even when it failed.
      const items =
        run.status === "SUCCEEDED"
          ? await fetchJson<Item[]>(
              `${api}/datasets/${run.defaultDatasetId}/items?clean=true&format=json&limit=${maxItems}`,
              { fetch: o.fetch, sleep: wait, init: { headers: auth } },
            )
          : [];
      await o.ledger.record({
        source: id,
        providerRunId: run.id,
        items: items.length,
        costUsd: run.usageTotalUsd ?? estimate,
      });
      if (run.status !== "SUCCEEDED")
        throw new SourceError("bad_response", `Apify run ${run.id} ended ${run.status}`);
      return mapValidated(o.site, o.config.actorId, items);
    },
    async health() {
      if (!o.token) return { ok: false, status: "bad_credentials", note: "APIFY_TOKEN not set" };
      const spent = await o.ledger.spentThisMonth();
      if (spent + estimateCost(o.config) > o.monthlyCapUsd)
        return {
          ok: false,
          status: "budget_paused",
          note: `$${spent.toFixed(2)} of $${o.monthlyCapUsd} used`,
        };
      return { ok: true };
    },
  };
}

/** Starting points for Settings; actor choice is confirmed by the Phase 2 comparison report. */
export const APIFY_DEFAULTS: Record<ApifySite, Omit<ApifyActorConfig, "enabled">> = {
  /**
   * Backup for the LinkedIn guest connector, used only when it is blocked_in_cloud (Phase 4 report,
   * docs/apify-actor-report.md §6). f_TPR=r259200 = posted in the last 3 days.
   */
  linkedin: {
    actorId: "valig/linkedin-jobs-scraper",
    input: {
      keywords: "{{query}}",
      location: "{{location}}",
      urlParam: [{ key: "f_TPR", value: "r259200" }],
      limit: "{{maxItems}}",
    },
    maxItems: 25,
    pricePer1000: 0.4,
    startFeeUsd: 0.001,
    detailMode: false,
  },
  naukri: {
    actorId: "",
    input: {
      keyword: "{{query}}",
      location: "{{location}}",
      maxItems: "{{maxItems}}",
      freshness: "{{days}}",
    },
    maxItems: 25,
    pricePer1000: 1,
    startFeeUsd: 0.005,
    detailMode: false,
  },
  indeed: {
    actorId: "",
    input: {
      position: "{{query}}",
      location: "{{location}}",
      country: "IN",
      maxItems: "{{maxItems}}",
      fromDays: "{{days}}",
    },
    maxItems: 25,
    pricePer1000: 1,
    startFeeUsd: 0.005,
    detailMode: false,
  },
  wellfound: {
    actorId: "",
    input: { keyword: "{{query}}", location: "{{location}}", maxItems: "{{maxItems}}" },
    maxItems: 25,
    pricePer1000: 1,
    startFeeUsd: 0.005,
    detailMode: false,
  },
};
