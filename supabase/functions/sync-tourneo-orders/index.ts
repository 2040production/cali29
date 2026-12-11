import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") || "";
    const caller = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await caller.auth.getUser();
    if (authError || !auth.user) return reply({ error: "authentication_required" }, 401);
    const { data: isAdmin, error: adminError } = await caller.rpc("cali29_is_shop_admin");
    if (adminError || !isAdmin) return reply({ error: "admin_required" }, 403);
    const endpoint = Deno.env.get("TOURNEO_ORDER_WEBHOOK_URL");
    const token = Deno.env.get("TOURNEO_WEBHOOK_TOKEN");
    if (!endpoint || !token) return reply({ error: "tourneo_sync_not_configured" }, 503);
    const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: events, error } = await db.from("tourneo_order_sync_outbox").select("id,order_id,payload,attempts").is("delivered_at", null).order("id").limit(50);
    if (error) throw error;
    let delivered = 0, failed = 0;
    for (const event of events || []) {
      try {
        const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", "x-cali29-token": token }, body: JSON.stringify(event.payload) });
        if (!response.ok) throw new Error(`TOURNEO HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
        const { error: updateError } = await db.from("tourneo_order_sync_outbox").update({ delivered_at: new Date().toISOString(), attempts: event.attempts + 1, last_error: null }).eq("id", event.id).is("delivered_at", null);
        if (updateError) throw updateError;
        delivered++;
      } catch (error) {
        const message = error instanceof Error ? error.message : "sync_failed";
        await db.from("tourneo_order_sync_outbox").update({ attempts: event.attempts + 1, last_error: message.slice(0, 1000) }).eq("id", event.id).is("delivered_at", null);
        failed++;
      }
    }
    const { count: pending } = await db.from("tourneo_order_sync_outbox").select("id", { count: "exact", head: true }).is("delivered_at", null);
    return reply({ success: true, processed: (events || []).length, delivered, failed, pending: pending || 0 });
  } catch (error) {
    console.error("sync-tourneo-orders", error);
    return reply({ error: error instanceof Error ? error.message : "sync_failed" }, 500);
  }
});
