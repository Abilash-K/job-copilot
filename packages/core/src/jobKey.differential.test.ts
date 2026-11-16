// Differential test: every expected value in __fixtures__/jobKey.cases.json was
// produced by running the real upstream Python module (ai-job-search
// tools/job_key.py, MIT, © 2026 Mads Lorentzen). The TS port must match byte for byte.
import { describe, expect, it } from "vitest";
import fixture from "./__fixtures__/jobKey.cases.json" with { type: "json" };
import { isCanonical, isLegacyShape, makeKey, slugify } from "./jobKey.js";

interface MakeKeyCase {
  company: string | null;
  title: string | null;
  url?: string | null;
  key: string;
}

const makeKeyCases = fixture.makeKey as MakeKeyCase[];

describe("jobKey matches the Python reference", () => {
  it("has a substantial corpus", () => {
    expect(makeKeyCases.length).toBeGreaterThanOrEqual(150);
  });
  it.each(makeKeyCases.map((c) => [JSON.stringify([c.company, c.title, c.url]), c] as const))(
    "makeKey %s",
    (_label, c) => {
      const key = "url" in c ? makeKey(c.company, c.title, c.url) : makeKey(c.company, c.title);
      expect(key).toBe(c.key);
    },
  );
  it.each(fixture.slugify.map((c) => [JSON.stringify(c.text), c] as const))(
    "slugify %s",
    (_label, c) => {
      expect(slugify(c.text)).toBe(c.slug);
    },
  );
  it.each(fixture.keys.map((c) => [JSON.stringify(c.key), c] as const))(
    "isCanonical / isLegacyShape %s",
    (_label, c) => {
      expect(isCanonical(c.key)).toBe(c.canonical);
      expect(isLegacyShape(c.key)).toBe(c.legacy);
    },
  );
});
