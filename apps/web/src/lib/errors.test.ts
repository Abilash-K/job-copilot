import { describe, expect, it } from "vitest";
import { friendlyError } from "./errors";

describe("friendlyError", () => {
  it.each([
    [new TypeError("Failed to fetch"), /Can't reach the server/],
    [{ message: "JWT expired" }, /session has expired/],
    [{ message: "new row violates row-level security policy", code: "42501" }, /permission/],
    [
      { message: "duplicate key value violates unique constraint", code: "23505" },
      /already exists/,
    ],
    [{ message: "Job not found", code: "not_found" }, /Not found/],
    [{ message: "Edge Function returned a non-2xx status code" }, /server had a problem/],
    [{ message: "Apify budget reached" }, /^Apify budget reached$/],
    [
      { message: 'GitHub dispatch failed: HTTP 403 {"message":"Resource not accessible"}' },
      /Actions: Read and write/,
    ],
    [{ message: "GITHUB_DISPATCH_TOKEN / GITHUB_REPO are not set" }, /isn't set up yet/],
    [null, /Something went wrong/],
  ])("%o", (e, re) => {
    expect(friendlyError(e)).toMatch(re);
  });
});
