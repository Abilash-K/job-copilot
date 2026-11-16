import { z } from "zod";

/** Upstream defaults from 04-job-evaluation.md: Technical 30, Experience 25, Behavioral 15, Career 30. */
export const DEFAULT_WEIGHTS = {
  technical: 30,
  experience: 25,
  behavioral: 15,
  career: 30,
} as const;

const score = z.number().int().min(0).max(100);

export const WeightsSchema = z
  .object({ technical: score, experience: score, behavioral: score, career: score })
  .refine((w) => w.technical + w.experience + w.behavioral + w.career === 100, {
    message: "Weights must sum to 100",
  });
export type Weights = z.infer<typeof WeightsSchema>;

export const DimensionScoresSchema = z.object({
  technical: score,
  experience: score,
  behavioral: score,
  career: score,
});
export type DimensionScores = z.infer<typeof DimensionScoresSchema>;

/** overall = Σ(score × weight) / 100, rounded to the nearest integer (section 7, step 3). */
export function overallScore(s: DimensionScores, w: Weights = DEFAULT_WEIGHTS): number {
  WeightsSchema.parse(w);
  const total =
    s.technical * w.technical +
    s.experience * w.experience +
    s.behavioral * w.behavioral +
    s.career * w.career;
  return Math.round(total / 100);
}
