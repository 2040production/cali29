import {createClient} from "https://esm.sh/@supabase/supabase-js@2";
Deno.serve(async req=>{
 const token=Deno.env.get("TOURNEO_STATUS_SYNC_TOKEN");
 if(req.method!=="POST"||!token||req.headers.get("x-tourneo-sync-token")!==token)return new Response(null,{status:403});
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
 const shop="5a2d6373-8f06-4fb9-ac90-a87d237a8cbc";
 const body=await req.json();

 if(body.action==='catalog'){
  const {data,error}=await db.from('products').select('id,name,price,sold_out,product_prices(quantity_min,total_price,city)').eq('shop_id',shop).eq('status','published').eq('track_stock',false);
  return error?new Response(null,{status:503}):Response.json(data);
 }
 const {data,error}=await db.rpc('apply_received_edit',{p:body});
 return error?new Response(null,{status:503}):Response.json(data);
});
