/* Unread account notices while browsing the shop. */
document.addEventListener('DOMContentLoaded',()=>{
  const button=document.getElementById('ouvrir-compte');
  if(!button||typeof supabaseClient==='undefined')return;
  const badge=document.createElement('span');badge.className='shop-account-notice-badge';badge.hidden=true;
  button.append(badge);
  const mobile=document.getElementById('ouvrir-compte-mobile');
  const mobileBadge=badge.cloneNode();if(mobile)mobile.append(mobileBadge);
  let current=null,busy=false;
  const show=count=>{for(const b of [badge,mobile&&mobileBadge].filter(Boolean)){b.hidden=!count;b.textContent=count>99?'99+':String(count);b.setAttribute('aria-label',count+' notification(s) non lue(s)');}};
  async function refresh(){
    if(busy)return;busy=true;
    try{
      const {data:session}=await supabaseClient.auth.getSession();
      const id=session.session?.user?.id;
      if(!id){current=null;show(0);return;}
      current=id;
      const {data,error}=await supabaseClient.rpc('customer_account_notifications');
      if(error)return;
      let read=new Set();
      try{read=new Set(JSON.parse(localStorage.getItem('account-bell-read:cali-client:'+id)||'[]'));}catch{}
      const count=(data||[]).filter(n=>!read.has(n.notice_id)).length;
      show(count);
    }catch{}finally{busy=false;}
  }
  window.addEventListener('cali29:orders-loaded',()=>void refresh());
  window.addEventListener('account-bell:refresh',()=>void refresh());
  window.addEventListener('account-bell:read',()=>void refresh());
  window.addEventListener('storage',()=>void refresh());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
  supabaseClient.auth.onAuthStateChange((_event,session)=>{
    if(!session){current=null;show(0);}
    setTimeout(()=>void refresh(),0);
  });
  void refresh();setInterval(()=>{if(!document.hidden)void refresh();},60000);
});
