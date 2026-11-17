/** One vocabulary for everything users see: job statuses and job sources. */
import type { JobStatus } from "@jc/core/browser";

export const STATUS_LABEL: Record<JobStatus, string> = {
  new: "Being scored",
  skipped: "Filtered out",
  ranked: "New match",
  shortlisted: "Shortlisted",
  tailored: "Ready to apply",
  applied: "Applied",
  screening: "Screening call",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  expired: "Closed",
  unreachable: "Link broken",
  dismissed: "Dismissed",
};

export const statusLabel = (s: string) => STATUS_LABEL[s as JobStatus] ?? s.replace(/_/g, " ");
