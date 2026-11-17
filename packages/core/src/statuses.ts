export const JOB_STATUSES = [
  "new",
  "skipped",
  "ranked",
  "shortlisted",
  "tailored",
  "applied",
  "screening",
  "interview",
  "offer",
  "rejected",
  "withdrawn",
  "expired",
  "unreachable",
  "dismissed",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Section 6.3: once in one of these, a job never shows as new again. */
export const LOCKED_STATUSES: readonly JobStatus[] = [
  "applied",
  "screening",
  "interview",
  "offer",
  "rejected",
  "withdrawn",
  "dismissed",
];
export const isLocked = (s: JobStatus): boolean => LOCKED_STATUSES.includes(s);
