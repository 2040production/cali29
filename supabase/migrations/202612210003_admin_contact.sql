begin;
create or replace function public.cali29_admin_contact(p_order uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.orders%rowtype; chat uuid;
begin
 if u is null or (public.is_platform_admin() or public.has_shop_role('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid,array['owner','admin','manager']::text[])) is not true then
  raise exception 'admin_required' using errcode='42501';
 end if;
 select * into o from public.orders where id=p_order and shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc' for update;
 if not found or o.customer_id is null or o.status not in ('pending','confirmed','preparing','shipped','not_delivered') then raise exception 'contact_unavailable';end if;
 insert into public.order_chats(order_id,opened_by,status) values(o.id,u,'open') on conflict(order_id) do nothing;
 select id into chat from public.order_chats where order_id=o.id and status='open' and deleted_at is null;
 if chat is null then raise exception 'chat_closed';end if;
 return chat;
end $$;
revoke all on function public.cali29_admin_contact(uuid) from public,anon;
grant execute on function public.cali29_admin_contact(uuid) to authenticated;
-- Keep existing membership checks and message validation in all four send routines.
do $migration$
declare f regprocedure; def text; n int:=0;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace
 and proname in ('admin_send_order_chat_message','send_order_chat_message','admin_send_order_chat_attachment','send_order_chat_attachment')
 loop
  def:=pg_get_functiondef(f);
  if position('o.status in (''confirmed'',''preparing'',''shipped'',''not_delivered'')' in def)=0 then raise exception 'Unexpected definition %',f;end if;
  execute replace(def,'o.status in (''confirmed'',''preparing'',''shipped'',''not_delivered'')',
  '(o.status in (''confirmed'',''preparing'',''shipped'',''not_delivered'') or (o.shop_id=''5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'' and o.status=''pending'' and c.opened_by is not null and c.deleted_at is null))');
  n:=n+1;
 end loop;
 if n<>4 then raise exception 'Unexpected sender count';end if;
end $migration$;
create or replace function public.guard_customer_order_chat_message()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.sender_role='customer' and not exists(
  select 1 from public.order_chats c join public.orders o on o.id=c.order_id
  where c.id=new.chat_id and c.status='open' and c.deleted_at is null and o.customer_id=new.sender_id
  and ((c.tourneo_order_id is not null and o.status in ('preparing','shipped','not_delivered'))
    or (o.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc' and o.status in ('pending','confirmed') and c.opened_by is not null))
 ) then raise exception 'chat_not_available' using errcode='42501';end if;
 return new;
end $$;
notify pgrst,'reload schema';
commit;
