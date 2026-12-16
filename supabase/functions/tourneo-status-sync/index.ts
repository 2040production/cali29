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
    if(body.status==="on_hold"||body.status==="hold_released"){
      const ref=String(body.reference);
      let query=db.from("orders").select("id").eq("shop_id","5a2d6373-8f06-4fb9-ac90-a87d237a8cbc");
      query=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref)?query.eq("id",ref):query.eq("order_number",ref);
      const {data:order,error:lookup}=await query.limit(1).maybeSingle();
      if(lookup||!order)return reply({error:"order_not_found"},404);
      for(const photo of (Array.isArray(body.photos)?body.photos:[]).slice(0,4)){
        if(!["image/jpeg","image/png","image/webp"].includes(photo.type)||!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(photo.name)||typeof photo.base64!=="string"||photo.base64.length>1400000)
          return reply({error:"invalid_photo"},400);
        const bytes=Uint8Array.from(atob(photo.base64),(v:string)=>v.charCodeAt(0));
        if(bytes.length>1048576)return reply({error:"invalid_photo"},400);
        const {error:upload}=await db.storage.from("customer-hold-photos").upload(order.id+"/"+photo.name,bytes,{contentType:photo.type,upsert:true});
        if(upload)throw upload;
      }
      const {error:holdError}=await db.rpc("apply_customer_order_hold",{p_reference:String(body.reference),p_active:body.status==="on_hold",p_reason:String(body.hold_reason||"").slice(0,500),p_paths:[],p_event:String(body.event_key)});
      if(holdError)throw holdError;
      return reply({success:true});
    }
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
