// Ported from community-portals freehire-search cli/tests/retry-backoff.test.ts and
// request-timeout.test.ts, adapted to the injected fetch/sleep (no global stubs).
// MIT License, Copyright (c) 2026 Mads Lorentzen and the community-portals contributors.
import { afterEach, describe, expect, test, vi } from "vitest";
import { SourceError, USER_AGENT, type FetchLike } from "../index.js";
import { apiGet, retryAfterMs } from "./helpers.js";

function stubFetch(responses: Array<() => Response>): { calls: number; fetch: FetchLike } {
  const state = {
    calls: 0,
    fetch: (async () => {
      const i = Math.min(state.calls, responses.length - 1);
      state.calls++;
      return (responses[i] as () => Response)();
    }) as FetchLike,
  };
  return state;
}

function recordWaits(): { waits: number[]; sleep: (ms: number) => Promise<void> } {
  const waits: number[] = [];
  return { waits, sleep: async (ms) => void waits.push(ms) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("apiGet retry/backoff", () => {
  test("retries a 429 and succeeds on the next attempt", async () => {
    const state = stubFetch([
      () => new Response("", { status: 429 }),
      () => new Response('{"data":[]}', { status: 200 }),
    ]);
    const envelope = await apiGet<unknown[]>("/x", { fetch: state.fetch, ...recordWaits() });
    expect(envelope).not.toBeNull();
    expect(state.calls).toBe(2);
  });

  test("returns the documented null on 404 without retrying", async () => {
    const state = stubFetch([() => new Response("", { status: 404 })]);
    expect(await apiGet("/x", { fetch: state.fetch, ...recordWaits() })).toBeNull();
    expect(state.calls).toBe(1);
  });

  test("gives up after the initial attempt plus six retries on persistent 5xx", async () => {
    const state = stubFetch([() => new Response("", { status: 500 })]);
    await expect(apiGet("/x", { fetch: state.fetch, ...recordWaits() })).rejects.toThrow(/500/);
    expect(state.calls).toBe(7);
  });

  test("fails fast on a connection error - no retry, per the graceful-degradation contract", async () => {
    const state = { calls: 0 };
    const err = await apiGet("/x", {
      fetch: async () => {
        state.calls++;
        throw new TypeError("Unable to connect");
      },
      ...recordWaits(),
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect(err).toMatchObject({ code: "network" });
    expect((err as Error).message).toMatch(/could not reach the freehire API/);
    expect(state.calls).toBe(1);
  });

  test("a 429 that never clears is SourceError('rate_limited', 429)", async () => {
    const state = stubFetch([() => new Response("", { status: 429 })]);
    await expect(apiGet("/x", { fetch: state.fetch, ...recordWaits() })).rejects.toMatchObject({
      code: "rate_limited",
      status: 429,
    });
  });

  test("an unparseable 2xx body is SourceError('bad_response')", async () => {
    const state = stubFetch([() => new Response("<html>", { status: 200 })]);
    await expect(apiGet("/x", { fetch: state.fetch, ...recordWaits() })).rejects.toMatchObject({
      code: "bad_response",
    });
  });
});

describe("Retry-After", () => {
  test("waits at least as long as the server asks before retrying a 429", async () => {
    const w = recordWaits();
    const state = stubFetch([
      () => new Response("", { status: 429, headers: { "Retry-After": "20" } }),
      () => new Response('{"data":[]}', { status: 200 }),
    ]);
    await apiGet<unknown[]>("/x", { fetch: state.fetch, ...w });
    expect(state.calls).toBe(2);
    expect(w.waits).toEqual([20_000]);
  });

  test("fails at once, naming the wait, when Retry-After exceeds the retry budget", async () => {
    const w = recordWaits();
    const state = stubFetch([
      () => new Response("", { status: 429, headers: { "Retry-After": "40" } }),
    ]);
    await expect(apiGet("/x", { fetch: state.fetch, ...w })).rejects.toThrow(
      /retry in 40s, past this CLI's 30s retry budget/,
    );
    expect(state.calls).toBe(1);
    expect(w.waits).toEqual([]);
  });

  test("bounds the TOTAL wait: repeated Retry-Afters stop once the budget is spent", async () => {
    const w = recordWaits();
    const state = stubFetch([
      () => new Response("", { status: 503, headers: { "Retry-After": "12" } }),
    ]);
    await expect(apiGet("/x", { fetch: state.fetch, ...w })).rejects.toThrow(/retry budget/);
    expect(w.waits).toEqual([12_000, 12_000]);
    expect(state.calls).toBe(3);
    expect(w.waits.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(30_000);
  });

  test("its own backoff schedule alone fits inside the budget", async () => {
    const w = recordWaits();
    const state = stubFetch([() => new Response("", { status: 500 })]);
    await expect(apiGet("/x", { fetch: state.fetch, ...w })).rejects.toThrow(/500/);
    expect(state.calls).toBe(7);
    expect(w.waits.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(30_000);
  });

  test("keeps its own backoff when the header asks for less", async () => {
    const w = recordWaits();
    const state = stubFetch([
      () => new Response("", { status: 429, headers: { "Retry-After": "0" } }),
      () => new Response('{"data":[]}', { status: 200 }),
    ]);
    await apiGet<unknown[]>("/x", { fetch: state.fetch, ...w });
    expect(w.waits[0]).toBeGreaterThanOrEqual(500);
  });

  test("parses delta-seconds and HTTP-dates, ignores junk", () => {
    const now = Date.parse("2026-10-18T12:00:00Z");
    expect(retryAfterMs("2", now)).toBe(2_000);
    expect(retryAfterMs("Sun, 18 Oct 2026 12:00:30 GMT", now)).toBe(30_000);
    expect(retryAfterMs("Sun, 18 Oct 2026 11:59:00 GMT", now)).toBe(0);
    expect(retryAfterMs("3600", now)).toBe(3_600_000);
    expect(retryAfterMs(null, now)).toBeNull();
    expect(retryAfterMs("soon", now)).toBeNull();
  });
});

describe("apiGet request timeout", () => {
  test("passes an AbortSignal timeout to fetch", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    let init: RequestInit | undefined;
    let requested = "";
    await apiGet("/jobs", {
      fetch: async (url, i) => {
        requested = url;
        init = i;
        return new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
      sleep: async () => {},
    });
    expect(timeout).toHaveBeenCalledTimes(1);
    expect(timeout).toHaveBeenCalledWith(15000);
    expect(init?.signal).toBe(timeout.mock.results[0]?.value);
    expect(requested).toBe("https://freehire.me/jobs");
    expect(new Headers(init?.headers).get("User-Agent")).toBe(USER_AGENT);
  });

  test("an abort timeout fails fast as SourceError('timeout')", async () => {
    await expect(
      apiGet("/x", {
        fetch: async () => {
          throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
        },
        sleep: async () => {},
      }),
    ).rejects.toMatchObject({ code: "timeout" });
  });
});
