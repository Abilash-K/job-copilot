/** Extract a job posting from a fetched HTML page: schema.org JobPosting JSON-LD first, then meta/visible text. */
import { htmlUnescape } from "./postingGuard.js";

export interface ExtractedPosting {
  title?: string;
  company?: string;
  location?: string;
  workMode?: "remote" | "hybrid" | "onsite";
  postedAt?: string;
  deadline?: string;
  employmentType?: string;
  /** Raw description (HTML or text) — caller MUST pass it through postingGuard before use. */
  descriptionHtml?: string;
  salary?: { min?: number; max?: number; currency?: string };
  via: "json-ld" | "meta" | "none";
}

type Json = Record<string, unknown>;
const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;
const date = (v: unknown) =>
  str(v)
    ?.slice(0, 10)
    .match(/^\d{4}-\d{2}-\d{2}$/)?.[0];

function* walk(node: unknown): Generator<Json> {
  if (Array.isArray(node)) for (const n of node) yield* walk(n);
  else if (node && typeof node === "object") {
    const o = node as Json;
    yield o;
    if (o["@graph"]) yield* walk(o["@graph"]);
  }
}

const isJobPosting = (o: Json) => {
  const t = o["@type"];
  return t === "JobPosting" || (Array.isArray(t) && t.includes("JobPosting"));
};

function location(jp: Json): string | undefined {
  const locs = Array.isArray(jp.jobLocation)
    ? jp.jobLocation
    : jp.jobLocation
      ? [jp.jobLocation]
      : [];
  const parts = locs
    .map((l) => {
      const a = ((l as Json).address ?? {}) as Json;
      const country =
        typeof a.addressCountry === "object"
          ? str((a.addressCountry as Json).name)
          : str(a.addressCountry);
      return [str(a.addressLocality), str(a.addressRegion), country].filter(Boolean).join(", ");
    })
    .filter(Boolean);
  return parts.length ? [...new Set(parts)].join(" / ") : undefined;
}

export function extractPosting(html: string): ExtractedPosting {
  for (const m of html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    let data: unknown;
    try {
      data = JSON.parse(m[1]!.trim());
    } catch {
      continue;
    }
    for (const o of walk(data)) {
      if (!isJobPosting(o)) continue;
      const org = (o.hiringOrganization ?? {}) as Json;
      const sal = ((o.baseSalary as Json)?.value ?? {}) as Json;
      const remote = o.jobLocationType === "TELECOMMUTE";
      const et = Array.isArray(o.employmentType)
        ? o.employmentType.join(", ")
        : str(o.employmentType);
      return {
        title: str(o.title) && htmlUnescape(str(o.title)!),
        company: str(org.name) ?? str(o.hiringOrganization),
        location: location(o) ?? (remote ? "Remote" : undefined),
        workMode: remote ? "remote" : undefined,
        postedAt: date(o.datePosted),
        deadline: date(o.validThrough),
        employmentType: et,
        descriptionHtml: str(o.description) && htmlUnescape(str(o.description)!),
        salary:
          typeof sal.minValue === "number" || typeof sal.maxValue === "number"
            ? {
                min: sal.minValue as number,
                max: sal.maxValue as number,
                currency: str((o.baseSalary as Json).currency),
              }
            : undefined,
        via: "json-ld",
      };
    }
  }
  const meta = (name: string) =>
    html.match(
      new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']*)["']`, "i"),
    )?.[1];
  const title = meta("og:title") ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1];
  if (title || body)
    return {
      title: title && htmlUnescape(title).trim(),
      descriptionHtml: body ?? html,
      via: "meta",
    };
  return { via: "none" };
}
