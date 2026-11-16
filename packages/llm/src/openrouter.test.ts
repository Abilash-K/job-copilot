import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { extractJson, LlmError, OpenRouterClient, parseModelList } from "./openrouter.js";

const Schema = z.object({ ok: z.boolean() });

function reply(status: number, body: unknown) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
}
const completion = (content: string) => reply(200, { choices: [{ message: { content } }] });

function client(responses: Response[], models = ["a:free", "b:free"]) {
  const fetchImpl = vi.fn(
    async (_url: string, _init?: RequestInit) => responses.shift() ?? reply(500, "exhausted"),
  );
  const c = new OpenRouterClient({
    apiKey: "k",
    models: { triage: models, tailor: models, review: models },
    appUrl: "https://x.pages.dev",
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
  return { c, fetchImpl };
}

describe("parseModelList", () => {
  it("accepts free models and rejects paid ones", () => {
    expect(parseModelList(" a:free , b:free ")).toEqual(["a:free", "b:free"]);
    expect(parseModelList(undefined)).toEqual([]);
    expect(() => parseModelList("openai/gpt-x")).toThrow(/Only :free/);
  });
});

describe("extractJson", () => {
  it("handles fences and surrounding chatter", () => {
    expect(extractJson('```json\n{"ok":true}\n```')).toEqual({ ok: true });
    expect(extractJson('Sure! {"ok":false} hope that helps')).toEqual({ ok: false });
  });
});

describe("OpenRouterClient.chatJson", () => {
  it("returns validated data and sends attribution headers", async () => {
    const { c, fetchImpl } = client([completion('{"ok":true}')]);
    const r = await c.chatJson("triage", [{ role: "user", content: "hi" }], Schema);
    expect(r).toEqual({ data: { ok: true }, model: "a:free" });
    const init = fetchImpl.mock.calls[0]![1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers["HTTP-Referer"]).toBe("https://x.pages.dev");
    expect(headers["X-Title"]).toBe("Job Hunt Copilot");
    expect(JSON.parse(init.body as string).response_format).toEqual({ type: "json_object" });
  });

  it("retries once on invalid JSON, then succeeds", async () => {
    const { c, fetchImpl } = client([completion("not json"), completion('{"ok":true}')]);
    const r = await c.chatJson("triage", [{ role: "user", content: "hi" }], Schema);
    expect(r.model).toBe("a:free");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("falls back to the next model on 429", async () => {
    const { c } = client([reply(429, "rate limited"), completion('{"ok":false}')]);
    const r = await c.chatJson("triage", [{ role: "user", content: "hi" }], Schema);
    expect(r).toEqual({ data: { ok: false }, model: "b:free" });
  });

  it("retries without response_format when a model rejects it with 400", async () => {
    const { c, fetchImpl } = client([
      reply(400, "response_format unsupported"),
      completion('{"ok":true}'),
    ]);
    const r = await c.chatJson("triage", [{ role: "user", content: "hi" }], Schema);
    expect(r.model).toBe("a:free");
    const second = JSON.parse((fetchImpl.mock.calls[1]![1] as RequestInit).body as string);
    expect(second.response_format).toBeUndefined();
  });

  it("flags rateLimited when every model returns 429 so work can be queued", async () => {
    const { c } = client([reply(429, "x"), reply(429, "y")]);
    const err = await c
      .chatJson("triage", [{ role: "user", content: "hi" }], Schema)
      .catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect((err as LlmError).rateLimited).toBe(true);
  });
});
