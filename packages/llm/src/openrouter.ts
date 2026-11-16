import type { ZodType, ZodTypeDef } from "zod";

export const OPENROUTER_BASE = "https://openrouter.ai/api/v1";

export type Task = "triage" | "tailor" | "review";
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface OpenRouterConfig {
  apiKey: string;
  /** Ordered fallback chain of free models per task (section 14, decision 1). */
  models: Record<Task, string[]>;
  appUrl?: string;
  appTitle?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly attempts: { model: string; status?: number; error: string }[],
    /** True when every model was rate-limited: caller should queue the work for the next run. */
    readonly rateLimited = false,
  ) {
    super(message);
    this.name = "LlmError";
  }
}

/** Parse a comma-separated env value into a model list; free (`:free`) models only. */
export function parseModelList(value: string | undefined): string[] {
  const list = (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const paid = list.filter((m) => !m.endsWith(":free"));
  if (paid.length) throw new Error(`Only :free models are allowed, got: ${paid.join(", ")}`);
  return list;
}

export function configFromEnv(
  env: Record<string, string | undefined> = process.env,
): OpenRouterConfig {
  const apiKey = env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set");
  return {
    apiKey,
    models: {
      triage: parseModelList(env.MODEL_TRIAGE),
      tailor: parseModelList(env.MODEL_TAILOR),
      review: parseModelList(env.MODEL_REVIEW),
    },
    appUrl: env.OPENROUTER_APP_URL,
    appTitle: env.OPENROUTER_APP_TITLE ?? "Job Hunt Copilot",
  };
}

/** Pull the first JSON object/array out of a model reply (handles ```json fences and chatter). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced?.[1] ?? text).trim();
  try {
    return JSON.parse(body);
  } catch {
    const start = body.search(/[[{]/);
    const end = Math.max(body.lastIndexOf("}"), body.lastIndexOf("]"));
    if (start >= 0 && end > start) return JSON.parse(body.slice(start, end + 1));
    throw new Error("No JSON found in model output");
  }
}

export class OpenRouterClient {
  private readonly fetch: typeof fetch;
  constructor(private readonly cfg: OpenRouterConfig) {
    this.fetch = cfg.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = {
      Authorization: `Bearer ${this.cfg.apiKey}`,
      "Content-Type": "application/json",
      "X-Title": this.cfg.appTitle ?? "Job Hunt Copilot",
    };
    if (this.cfg.appUrl) h["HTTP-Referer"] = this.cfg.appUrl;
    return h;
  }

  /** One raw completion against one model. Throws with `.status` on HTTP errors. */
  async complete(
    model: string,
    messages: ChatMessage[],
    opts: { json?: boolean; temperature?: number } = {},
  ): Promise<string> {
    const body: Record<string, unknown> = { model, messages, temperature: opts.temperature ?? 0.2 };
    if (opts.json) body.response_format = { type: "json_object" };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.cfg.timeoutMs ?? 90_000);
    try {
      const res = await this.fetch(`${OPENROUTER_BASE}/chat/completions`, {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const text = await res.text();
      if (!res.ok)
        throw Object.assign(new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`), {
          status: res.status,
        });
      const data = JSON.parse(text) as {
        choices?: { message?: { content?: string } }[];
        error?: { message?: string; code?: number };
      };
      if (data.error) {
        throw Object.assign(new Error(data.error.message ?? "OpenRouter error"), {
          status: data.error.code ?? 502,
        });
      }
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== "string" || !content.trim()) {
        throw Object.assign(new Error("Empty completion"), { status: 502 });
      }
      return content;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Structured call for a task: walk the task's free-model chain. Per model: request JSON mode,
   * validate with Zod, retry once on invalid JSON. 429/5xx/invalid twice → next model.
   */
  async chatJson<T>(
    task: Task,
    messages: ChatMessage[],
    schema: ZodType<T, ZodTypeDef, unknown>,
  ): Promise<{ data: T; model: string }> {
    const models = this.cfg.models[task];
    if (!models.length)
      throw new Error(`No models configured for task "${task}" (MODEL_${task.toUpperCase()})`);
    const attempts: LlmError["attempts"] = [];
    let allRateLimited = true;

    for (const model of models) {
      let jsonMode = true;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const msgs =
            attempt === 0
              ? messages
              : [
                  ...messages,
                  {
                    role: "user" as const,
                    content:
                      "Your previous reply was not valid JSON for the required schema. Reply with ONLY the JSON object.",
                  },
                ];
          const raw = await this.complete(model, msgs, { json: jsonMode });
          allRateLimited = false;
          let candidate: unknown;
          try {
            candidate = extractJson(raw);
          } catch (pe) {
            attempts.push({ model, error: `invalid JSON: ${(pe as Error).message}` });
            continue; // retry once on the same model
          }
          const parsed = schema.safeParse(candidate);
          if (parsed.success) return { data: parsed.data, model };
          attempts.push({ model, error: `schema mismatch: ${parsed.error.message.slice(0, 200)}` });
        } catch (e) {
          const status = (e as { status?: number }).status;
          attempts.push({ model, status, error: (e as Error).message });
          if (status === 400 && jsonMode) {
            // Some free models reject response_format; retry this model without it.
            jsonMode = false;
            allRateLimited = false;
            continue;
          }
          if (status !== 429) allRateLimited = false;
          // 429 / 5xx / 404 / network / other: move on to the next model
          break;
        }
      }
    }
    throw new LlmError(`All models failed for task "${task}"`, attempts, allRateLimited);
  }

  /** Lists currently available free models (ids ending in ":free"). */
  async listFreeModels(): Promise<
    { id: string; context_length?: number; supported_parameters?: string[] }[]
  > {
    const res = await this.fetch(`${OPENROUTER_BASE}/models`, { headers: this.headers() });
    if (!res.ok) throw new Error(`HTTP ${res.status} listing models`);
    const data = (await res.json()) as {
      data: { id: string; context_length?: number; supported_parameters?: string[] }[];
    };
    return data.data.filter((m) => m.id.endsWith(":free"));
  }
}
