document.addEventListener('DOMContentLoaded',async()=>{
  if(typeof supabaseClient==='undefined')return;
  const {data}=await supabaseClient.auth.getSession();if(!data.session?.user)return;
  const [a,b]=await Promise.all([supabaseClient.rpc('has_shop_role',{p_shop_id:CALI29_SHOP_ID,p_roles:['owner','admin','manager']}),supabaseClient.rpc('is_platform_admin')]);
  if(!a.data&&!b.data)return;
  window.mountAccountBell({host:document.getElementById('caliAdminBellHost'),key:'cali-admin:'+data.session.user.id,
    load:async()=>{
      const {data:events,error}=await supabaseClient.from('admin_notifications').select('id,event_type,order_id,chat_id,title,body,created_at').eq('shop_id',CALI29_SHOP_ID).order('created_at',{ascending:false}).limit(50);
      if(error)throw error;
      const rows=(events||[]).filter(n=>n.event_type==='new_message').map(n=>({id:'event:'+n.id,title:n.title,body:n.body,date:n.created_at,target:'discussions'}));
      for(const o of (typeof commandesSupabase!=='undefined'?commandesSupabase:[])){
        if(o.status==='pending')rows.unshift({id:'order:'+o.id,title:'Commande '+o.order_number,body:'En attente',date:o.created_at,target:'commandes'});
        if(o.chatUnread)rows.unshift({id:'chat:'+o.id+':'+o.chatUnread,title:'Discussion · '+o.order_number,body:o.chatUnread+' message(s) non lu(s)',target:'discussions'});
      }
      return rows;
    },navigate:r=>document.querySelector('[data-admin-tab="'+r.target+'"]')?.click()});
});