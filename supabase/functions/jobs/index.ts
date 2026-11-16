// Supabase Edge Function entry (Deno). The logic is shared TypeScript bundled into ./handler.js
// by `pnpm build:functions` (source: supabase/functions-src/jobs.ts). Do not edit handler.js by hand.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { handle } from "./handler.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const auth = req.headers.get("Authorization") ?? "";
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data } = await db.auth.getUser();
  if (!data.user) return Response.json({ error: "unauthorized" }, { status: 401, headers: cors });
  try {
    const { status, body } = await handle(
      await req.json().catch(() => ({})),
      db,
      Deno.env.toObject(),
    );
    return Response.json(body, { status, headers: cors });
  } catch (e) {
    console.error(e);
    return Response.json({ error: (e as Error).message }, { status: 500, headers: cors });
  }
});
