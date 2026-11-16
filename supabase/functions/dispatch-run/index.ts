// Supabase Edge Function: dispatch-run (spec sections 3 and 10).
// Phase 0: authenticates the caller and records a `runs` row. The GitHub workflow_dispatch
// call is wired in Phase 2 (fetch) / Phase 3 (tailor).
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const auth = req.headers.get("Authorization") ?? "";
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: cors });

  const { kind = "fetch" } = (await req.json().catch(() => ({}))) as { kind?: string };
  const { data, error } = await supabase
    .from("runs")
    .insert({
      kind,
      trigger: "manual",
      status: "not_implemented",
      started_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error)
    return new Response(JSON.stringify({ error: error.message }), { status: 400, headers: cors });
  return new Response(JSON.stringify({ run_id: data.id, note: "dispatch arrives in Phase 2" }), {
    headers: { ...cors, "Content-Type": "application/json" },
  });
});
