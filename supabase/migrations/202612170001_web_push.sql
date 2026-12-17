begin;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists supabase_vault with schema vault;

create table public.web_push_subscriptions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 endpoint text not null unique,
 p256dh text not null,
 auth_key text not null,
 updated_at timestamptz not null default now()
);
alter table public.web_push_subscriptions enable row level security;
revoke all on public.web_push_subscriptions from public,anon,authenticated;
create table public.web_push_queue (
 id bigint generated always as identity primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 event_key text not null,
 title text not null,
 body text not null,
 created_at timestamptz not null default now(),
 attempts integer not null default 0,
 next_attempt timestamptz not null default now(),
 leased_until timestamptz,
 unique(user_id,event_key)
);
alter table public.web_push_queue enable row level security;
revoke all on public.web_push_queue from public,anon,authenticated;

create function public.register_web_push(p_endpoint text,p_p256dh text,p_auth text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_endpoint !~ '^https://([a-zA-Z0-9-]+[.])*(push[.]services[.]mozilla[.]com|fcm[.]googleapis[.]com|web[.]push[.]apple[.]com|notify[.]windows[.]com|push[.]apple[.]com)/'
    or length(p_endpoint)>2048 or p_p256dh !~ '^[A-Za-z0-9_-]{80,100}$' or p_auth !~ '^[A-Za-z0-9_-]{20,30}$' then
  raise exception 'invalid_subscription' using errcode='22023';
 end if;
 insert into public.web_push_subscriptions(user_id,endpoint,p256dh,auth_key)
 values(auth.uid(),p_endpoint,p_p256dh,p_auth)
 on conflict(endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth_key=excluded.auth_key,updated_at=now();
end $$;
create function public.unregister_web_push(p_endpoint text)
returns void language sql security definer set search_path='' as $$
 delete from public.web_push_subscriptions where user_id=auth.uid() and endpoint=p_endpoint;
$$;
revoke all on function public.register_web_push(text,text,text),public.unregister_web_push(text) from public,anon;
grant execute on function public.register_web_push(text,text,text),public.unregister_web_push(text) to authenticated;

create function public.enqueue_web_push(p_user uuid,p_key text,p_title text,p_body text)
returns void language sql security definer set search_path='' as $$
 insert into public.web_push_queue(user_id,event_key,title,body)
 select p_user,p_key,p_title,p_body where exists(select 1 from public.web_push_subscriptions where user_id=p_user)
 on conflict(user_id,event_key) do nothing;
$$;
revoke all on function public.enqueue_web_push(uuid,text,text,text) from public,anon,authenticated;
create function public.claim_web_push()
returns table(id bigint,user_id uuid,title text,body text,subscriptions jsonb)
language plpgsql security definer set search_path='' as $$
begin
 return query with picked as (
  select q.id from public.web_push_queue q where q.next_attempt<=now() and (q.leased_until is null or q.leased_until<now())
  order by q.id limit 50 for update skip locked
 ), claimed as (
  update public.web_push_queue q set leased_until=now()+interval '3 minutes',attempts=q.attempts+1
  from picked p where q.id=p.id returning q.*
 )
 select c.id,c.user_id,c.title,c.body,coalesce((select jsonb_agg(jsonb_build_object('endpoint',s.endpoint,'keys',jsonb_build_object('p256dh',s.p256dh,'auth',s.auth_key)))
 from public.web_push_subscriptions s where s.user_id=c.user_id),'[]'::jsonb) from claimed c;
end $$;
create function public.finish_web_push(p_id bigint,p_retry boolean,p_gone text[])
returns void language plpgsql security definer set search_path='' as $$
begin
 delete from public.web_push_subscriptions s using public.web_push_queue q
 where q.id=p_id and s.user_id=q.user_id and s.endpoint=any(coalesce(p_gone,'{}'::text[]));
 if p_retry then
  update public.web_push_queue set leased_until=null,next_attempt=now()+interval '2 minutes' where id=p_id and attempts<5;
  delete from public.web_push_queue where id=p_id and attempts>=5;
 else delete from public.web_push_queue where id=p_id; end if;
end $$;
create function public.web_push_dispatch_secret() returns text
language sql security definer set search_path='' as $$
 select decrypted_secret from vault.decrypted_secrets where name='web_push_dispatch' limit 1;
$$;
revoke all on function public.claim_web_push(),public.finish_web_push(bigint,boolean,text[]),public.web_push_dispatch_secret() from public,anon,authenticated;
grant execute on function public.claim_web_push(),public.finish_web_push(bigint,boolean,text[]),public.web_push_dispatch_secret() to service_role;
do $$
begin
 if not exists(select 1 from vault.secrets where name='web_push_dispatch') then
  perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'web_push_dispatch');
 end if;
end $$;

create function public.cali_push_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare u uuid; shop uuid; r record; k text;
begin
 k:=tg_table_name||':'||new.id::text;
 if tg_table_name='orders' then
  if tg_op='INSERT' then
   for r in select user_id from public.shop_members where shop_id=new.shop_id and is_active and role in ('owner','admin') loop
    perform public.enqueue_web_push(r.user_id,k,'Nouvelle commande','Une commande CALI29 est à traiter.');
   end loop;
  elsif new.status is distinct from old.status then
   perform public.enqueue_web_push(new.customer_id,k||':'||new.status,'Commande mise à jour','Consulte ton espace client.');
  end if;
 elsif tg_table_name='order_chat_messages' then
  select o.customer_id,o.shop_id into u,shop from public.order_chats c join public.orders o on o.id=c.order_id where c.id=new.chat_id and c.status='open';
  if not found then return new; end if;
  if new.sender_role<>'customer' then perform public.enqueue_web_push(u,k,'Nouveau message','Une discussion de commande a été mise à jour.'); end if;
  if new.sender_role<>'admin' then
   for r in select user_id from public.shop_members where shop_id=shop and is_active and role in ('owner','admin') loop
    perform public.enqueue_web_push(r.user_id,k,'Nouveau message','Une discussion CALI29 a été mise à jour.');
   end loop;
  end if;
 end if;
 return new;
end $$;
revoke all on function public.cali_push_event() from public,anon,authenticated;
create trigger push_cali_orders after insert or update of status on public.orders for each row execute function public.cali_push_event();
create trigger push_cali_messages after insert on public.order_chat_messages for each row execute function public.cali_push_event();
select cron.schedule('web-push-dispatch','* * * * *',
 $job$select net.http_post(url:='https://vexntpftkynijqssqwro.supabase.co/functions/v1/web-push-dispatch',
 headers:=jsonb_build_object('Content-Type','application/json','apikey','eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZleG50cGZ0a3luaWpxc3Nxd3JvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxMDgwNzMsImV4cCI6MjExMDY4NDA3M30.G5HwZhR2nk6FoEwkDkuUUefp0sYl-9lnwOFj7H6Fflw','Authorization','Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZleG50cGZ0a3luaWpxc3Nxd3JvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxMDgwNzMsImV4cCI6MjExMDY4NDA3M30.G5HwZhR2nk6FoEwkDkuUUefp0sYl-9lnwOFj7H6Fflw','x-dispatch-secret',public.web_push_dispatch_secret()),
 body:='{}'::jsonb,timeout_milliseconds:=60000);$job$);
notify pgrst,'reload schema';
commit;

