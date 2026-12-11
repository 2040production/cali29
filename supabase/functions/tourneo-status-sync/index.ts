import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-tourneo-sync-token", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  const expected = Deno.env.get("TOURNEO_STATUS_SYNC_TOKEN");
  if (!expected || req.headers.get("x-tourneo-sync-token") !== expected) return reply({ error: "sync_unauthorized" }, 401);
  try {
    const body = await req.json();
    if (!body?.reference || !body?.status || !body?.event_key) return reply({ error: "invalid_sync_payload" }, 400);
    const url = Deno.env.get("SUPABASE_URL")!;
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.rpc("apply_tourneo_order_status", {
      p_reference: String(body.reference), p_status: String(body.status),
      p_event_key: String(body.event_key), p_tourneo_order_id: body.tourneo_order_id || null,
    });
    if (error) throw error;
    return reply({ success: true, result: data });
  } catch (error) {
    console.error("tourneo-status-sync", error);
    return reply({ error: error instanceof Error ? error.message : "sync_failed" }, 400);
  }
});
