// Ported from community-portals linkedin-search cli/tests/retry-backoff.test.ts and
// request-timeout.test.ts, adapted to the injected fetch/sleep.
// MIT License, Copyright (c) 2026 Mads Lorentzen and the community-portals contributors.
import { afterEach, describe, expect, test, vi } from "vitest";
import { SourceError, type FetchLike } from "../index.js";
import { htmlFetch } from "./helpers.js";

/** Node's Response rejects statuses outside 200-599 (LinkedIn's 999), so fake one. */
function statusResponse(status: number): Response {
  if (status >= 200 && status <= 599) return new Response("", { status });
  return {
    status,
    ok: false,
    statusText: "",
    headers: new Headers(),
    text: async () => "",
  } as unknown as Response;
}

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

function recordSleeps(): { waits: number[]; sleep: (ms: number) => Promise<void> } {
  const waits: number[] = [];
  return { waits, sleep: async (ms) => void waits.push(ms) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("htmlFetch retry/backoff", () => {
  test("retries a 429 and succeeds on the next attempt", async () => {
    const s = recordSleeps();
    const state = stubFetch([
      () => new Response("", { status: 429 }),
      () => new Response("<html>ok</html>", { status: 200 }),
    ]);

    const html = await htmlFetch("https://www.linkedin.com/x", { fetch: state.fetch, ...s });
    expect(html).toContain("ok");
    expect(state.calls).toBe(2);
    expect(s.waits).toHaveLength(1);
  });

  test("returns the documented empty string on 404 without retrying", async () => {
    const s = recordSleeps();
    const state = stubFetch([() => new Response("", { status: 404 })]);

    expect(await htmlFetch("https://www.linkedin.com/x", { fetch: state.fetch, ...s })).toBe("");
    expect(state.calls).toBe(1);
    expect(s.waits).toEqual([]);
  });

  test("gives up after the initial attempt plus six retries on persistent 5xx", async () => {
    const s = recordSleeps();
    const state = stubFetch([() => new Response("", { status: 500 })]);

    await expect(
      htmlFetch("https://www.linkedin.com/x", { fetch: state.fetch, ...s }),
    ).rejects.toThrow(/500/);
    expect(state.calls).toBe(7);
  });

  test("backoff doubles from 500ms with < 500ms jitter, capped at 8s", async () => {
    const s = recordSleeps();
    const state = stubFetch([() => new Response("", { status: 503 })]);
    await expect(
      htmlFetch("https://www.linkedin.com/x", { fetch: state.fetch, ...s, random: () => 0.999 }),
    ).rejects.toBeInstanceOf(SourceError);
    expect(s.waits).toEqual([999, 1499, 2499, 4499, 8499, 8499]);
  });
});

// Spec decision 4: the classification the runner uses for `blocked_in_cloud`.
describe("htmlFetch error classification", () => {
  for (const status of [999, 403]) {
    test(`HTTP ${status} is SourceError("blocked") with no retry`, async () => {
      const s = recordSleeps();
      const state = stubFetch([() => statusResponse(status)]);
      const err = await htmlFetch("https://www.linkedin.com/x", { fetch: state.fetch, ...s }).catch(
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(SourceError);
      expect(err).toMatchObject({ code: "blocked", status });
      expect(state.calls).toBe(1);
    });
  }

  test("429 after all retries is SourceError('blocked', 429)", async () => {
    const s = recordSleeps();
    const state = stubFetch([() => new Response("", { status: 429 })]);
    const err = await htmlFetch("https://www.linkedin.com/x", { fetch: state.fetch, ...s }).catch(
      (e: unknown) => e,
    );
    expect(err).toMatchObject({ code: "blocked", status: 429 });
    expect(state.calls).toBe(7);
  });

  test("a rejected fetch is SourceError('network'); an abort timeout is 'timeout'", async () => {
    const s = recordSleeps();
    const net = await htmlFetch("https://www.linkedin.com/x", {
      fetch: async () => {
        throw new TypeError("fetch failed");
      },
      ...s,
    }).catch((e: unknown) => e);
    expect(net).toMatchObject({ code: "network" });

    const timeout = await htmlFetch("https://www.linkedin.com/x", {
      fetch: async () => {
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      },
      ...s,
    }).catch((e: unknown) => e);
    expect(timeout).toMatchObject({ code: "timeout" });
  });
});

describe("htmlFetch request timeout", () => {
  test("passes an AbortSignal timeout to fetch", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    let init: RequestInit | undefined;
    const fetch: FetchLike = async (_url, i) => {
      init = i;
      return new Response("<html></html>", { status: 200 });
    };

    await htmlFetch("https://www.linkedin.com/jobs-guest/jobs/api/x", {
      fetch,
      sleep: async () => {},
    });
    expect(timeout).toHaveBeenCalledTimes(1);
    expect(timeout).toHaveBeenCalledWith(15000);
    expect(init?.signal).toBe(timeout.mock.results[0]?.value);
  });
});
