import {createClient} from "https://esm.sh/@supabase/supabase-js@2";
Deno.serve(async req=>{
 const token=Deno.env.get("TOURNEO_STATUS_SYNC_TOKEN");
 if(req.method!=="POST"||!token||req.headers.get("x-tourneo-sync-token")!==token)return new Response(null,{status:403});
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
 const shop="5a2d6373-8f06-4fb9-ac90-a87d237a8cbc";
 const body=await req.json();
 const {data,error}=await db.from("products").select("name,id,sold_out").eq("shop_id",shop).eq("status","published");
 if(error||!data)return new Response(null,{status:503});
 if(body.action==="list")return Response.json(data.map(({name,sold_out})=>({name,sold_out})));
 const matches=data.filter(x=>x.name===body.name);
 if(body.action!=="set"||matches.length!==1||typeof body.sold_out!=="boolean")return new Response(null,{status:400});
 const {data:row,error:bad}=await db.from("products").update({sold_out:body.sold_out}).eq("shop_id",shop).eq("id",matches[0].id).eq("name",body.name).eq("status","published").eq("sold_out",!body.sold_out).select("sold_out").maybeSingle();
 if(bad||!row)return new Response(null,{status:409});
 return Response.json(row);
});
