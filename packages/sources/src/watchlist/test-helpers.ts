/** Test-only helpers: recorded-fixture loader and a routing fake fetch (no real network). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FetchLike } from "../index.js";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "__fixtures__");

export function fixture(name: string): string {
  return readFileSync(join(FIXTURES, name), "utf8");
}

export interface FakeRoute {
  /** Substring or regex matched against the request URL. */
  match: string | RegExp;
  status?: number;
  body?: string;
  headers?: Record<string, string>;
  /** Return 304 when the request's If-None-Match equals this. */
  etag?: string;
}

export interface RecordedCall {
  url: string;
  headers: Record<string, string>;
}

export function fakeFetch(routes: FakeRoute[]): { fetch: FetchLike; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const fetch: FetchLike = async (input, init) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      headers[k] = v;
    });
    calls.push({ url: input, headers });
    const route = routes.find((r) =>
      typeof r.match === "string" ? input.includes(r.match) : r.match.test(input),
    );
    if (!route) throw new Error(`Unexpected request in test: ${input}`);
    const h = new Headers(route.headers);
    if (route.etag) {
      h.set("etag", route.etag);
      if (headers["if-none-match"] === route.etag)
        return new Response(null, { status: 304, headers: h });
    }
    return new Response(route.body ?? "", { status: route.status ?? 200, headers: h });
  };
  return { fetch, calls };
}

export const noSleep = async (_ms: number): Promise<void> => {};
