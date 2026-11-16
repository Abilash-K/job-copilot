/*
 * LinkedIn guest-endpoint source. Ported from community-portals `linkedin-search`.
 * MIT License, Copyright (c) 2026 Mads Lorentzen and the community-portals contributors.
 */
export {
  createLinkedInSource,
  buildSearchUrl,
  normalizeId as normalizeLinkedInId,
  cardToRawJob as linkedInCardToRawJob,
  type LinkedInSource,
  type LinkedInSourceOptions,
  type LinkedInRunStats,
} from "./source.js";
export {
  jobageToTPR,
  minutesToTPR,
  workTypeFlag,
  parseJobCards as parseLinkedInJobCards,
  parseJobDetail as parseLinkedInJobDetail,
  type JobCard as LinkedInJobCard,
  type JobDetail as LinkedInJobDetail,
} from "./helpers.js";
