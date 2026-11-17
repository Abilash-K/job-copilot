/** Filter settings schema (browser-safe: zod only). Used by prefilter.ts and the Settings UI. */
import { z } from "zod";

export const FiltersSchema = z.object({
  companyBlocklist: z
    .array(z.object({ name: z.string(), aliases: z.array(z.string()).default([]) }))
    .default([]),
  titleExclude: z
    .array(z.string())
    .default(["senior", "lead", "manager", "principal", "sales", "intern"]),
  titleRequired: z.array(z.string()).default(["analyst"]),
  maxYearsRequired: z.number().int().min(0).default(4),
  locations: z.array(z.string()).default(["chennai", "india", "remote"]),
  skills: z.array(z.string()).default([]),
  minKeywordOverlap: z.number().min(0).max(1).default(0.1),
  minScoreInInbox: z.number().int().min(0).max(100).default(0),
  maxJobAgeDays: z.number().int().min(1).default(14),
});
export type Filters = z.infer<typeof FiltersSchema>;
