/** Everything the owner can change in Settings (spec section 14 decision 5), stored in profiles.filters. */
import { z } from "zod";
import { FiltersSchema } from "./filters.js";

const ApifySiteSchema = z.object({
  enabled: z.boolean().default(false),
  actorId: z.string().default(""),
  input: z.record(z.string(), z.unknown()).default({}),
  maxItems: z.number().int().min(1).max(200).default(25),
  pricePer1000: z.number().min(0).default(1),
  startFeeUsd: z.number().min(0).default(0.005),
  detailMode: z.boolean().default(false),
});

/**
 * Recommended LinkedIn backup actor (Phase 4 comparison, docs/apify-actor-report.md §6). Runs only when
 * the free LinkedIn connector is blocked from the cloud; off until the owner switches it on.
 */
export const APIFY_LINKEDIN_RECOMMENDED = {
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
};

export const AppSettingsSchema = FiltersSchema.extend({
  queries: z
    .array(z.string().min(2))
    .default([
      "business analyst",
      "associate business analyst",
      "product analyst",
      "business systems analyst",
    ]),
  searchLocations: z
    .array(z.object({ location: z.string(), remote: z.boolean().default(false) }))
    .default([
      { location: "Chennai, Tamil Nadu, India", remote: false },
      { location: "India", remote: true },
    ]),
  sources: z
    .object({
      linkedin: z
        .object({
          enabled: z.boolean().default(true),
          maxRunsPerDay: z.number().int().min(0).default(2),
          /** Spec decision 4: ≤ 4 queries × 25 results per run. */
          maxQueries: z.number().int().min(1).max(4).default(4),
          location: z.string().default("Chennai, Tamil Nadu, India"),
        })
        .default({}),
      watchlist: z.object({ enabled: z.boolean().default(true) }).default({}),
      adzuna: z.object({ enabled: z.boolean().default(true) }).default({}),
      freehire: z.object({ enabled: z.boolean().default(true) }).default({}),
      apify: z
        .object({
          monthlyBudgetUsd: z.number().min(0).max(5).default(4.5),
          naukri: ApifySiteSchema.default({}),
          indeed: ApifySiteSchema.default({}),
          wellfound: ApifySiteSchema.default({}),
          linkedin: ApifySiteSchema.default(APIFY_LINKEDIN_RECOMMENDED),
        })
        .default({}),
    })
    .default({}),
  /**
   * The owner's 30-day plan, as weekly targets for the Tracker funnel (Phase 5). Defaults are a
   * starting point, not from the spec: edit them in Settings → Search & sources.
   */
  plan: z
    .object({
      weeklyApplications: z.number().int().min(0).max(200).default(15),
      weeklyScreens: z.number().int().min(0).max(100).default(3),
      weeklyInterviews: z.number().int().min(0).max(50).default(1),
    })
    .default({}),
  dailyLlmRequests: z.number().int().min(1).max(1000).default(45),
  llmBatchSize: z.number().int().min(1).max(10).default(5),
});
export type AppSettings = z.infer<typeof AppSettingsSchema>;

/** Never throws: invalid stored settings fall back field-by-field to defaults. */
export function parseSettings(raw: unknown): AppSettings {
  const r = AppSettingsSchema.safeParse(raw ?? {});
  if (r.success) return r.data;
  const base = AppSettingsSchema.parse({});
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  for (const k of Object.keys(base) as (keyof AppSettings)[]) {
    const one = AppSettingsSchema.shape[k].safeParse(obj[k]);
    if (one.success) (base as Record<string, unknown>)[k] = one.data;
  }
  return base;
}
