// Supabase Edge Function entry (Deno). Logic: supabase/functions-src/dispatch.ts, bundled into ./handler.js
// by `pnpm build:functions`. Do not edit handler.js by hand.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { dispatch } from "./handler.js";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

/** Constant-time string compare for the cron secret. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const env = Deno.env.toObject();
  const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });

  let userId: string | null = null;
  const cronSecret = req.headers.get("X-Cron-Secret");
  if (cronSecret) {
    if (!env.CRON_SECRET || !safeEqual(cronSecret, env.CRON_SECRET)) {
      return Response.json({ error: "forbidden" }, { status: 403, headers: cors });
    }
  } else {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data } = await admin.auth.getUser(jwt);
    if (!data.user) return Response.json({ error: "unauthorized" }, { status: 401, headers: cors });
    userId = data.user.id;
  }

  try {
    const r = await dispatch({ raw: await req.json().catch(() => ({})), admin, userId, env });
    if (r.background) {
      if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(r.background);
      else await r.background;
    }
    return Response.json(r.body, { status: r.status, headers: cors });
  } catch (e) {
    console.error(e);
    return Response.json({ error: (e as Error).message }, { status: 500, headers: cors });
  }
});
