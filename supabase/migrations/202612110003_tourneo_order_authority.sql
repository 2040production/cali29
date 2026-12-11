begin;

create table if not exists public.tourneo_order_status_events (
  event_key text primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  status text not null,
  received_at timestamptz not null default now()
);
alter table public.tourneo_order_status_events enable row level security;
revoke all on public.tourneo_order_status_events from public, anon, authenticated;
grant select,insert on public.tourneo_order_status_events to service_role;

create table if not exists public.tourneo_order_sync_outbox (
  id bigint generated always as identity primary key,
  order_id uuid not null unique references public.orders(id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  attempts integer not null default 0,
  last_error text
);
alter table public.tourneo_order_sync_outbox enable row level security;
revoke all on public.tourneo_order_sync_outbox from public,anon,authenticated;
grant select,update on public.tourneo_order_sync_outbox to service_role;

create or replace function public.cali29_is_shop_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select (select public.is_platform_admin()) or
    (select public.has_shop_role('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid,array['owner','admin','manager']::text[]))
$$;
revoke all on function public.cali29_is_shop_admin() from public,anon;
grant execute on function public.cali29_is_shop_admin() to authenticated;

create or replace function public.enqueue_tourneo_order_import()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_items jsonb;
begin
  if new.shop_id<>'5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid then return new; end if;
  select coalesce(jsonb_agg(jsonb_build_object('name',i.product_name,'unit',coalesce(nullif(i.product_description,''),'unité'),
    'quantity',i.quantity,'unit_price',i.unit_price) order by i.created_at,i.id),'[]'::jsonb) into v_items
    from public.order_items i where i.order_id=new.id;
  insert into public.tourneo_order_sync_outbox(order_id,payload) values(new.id,jsonb_build_object(
    'reference',new.order_number,'cali29_order_id',new.id,'customer_id',new.customer_id,
    'customer_name',new.customer_name,'customer_phone',new.customer_phone,
    'delivery',new.delivery_address,'items',v_items,'total',new.total,
    'totals',jsonb_build_object('subtotal',new.subtotal,'discount',new.discount,'delivery_fee',new.delivery_fee,'total',new.total)))
    on conflict(order_id) do nothing;
  return new;
end $$;
drop trigger if exists tourneo_order_import_outbox on public.orders;
create trigger tourneo_order_import_outbox after insert on public.orders
  for each row execute function public.enqueue_tourneo_order_import();

create or replace function public.refresh_tourneo_order_import_items()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_items jsonb; v_order_id uuid := new.order_id; v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id=v_order_id;
  if not found or v_order.shop_id<>'5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid then return new; end if;
  select coalesce(jsonb_agg(jsonb_build_object('name',i.product_name,'unit',coalesce(nullif(i.product_description,''),'unité'),
    'quantity',i.quantity,'unit_price',i.unit_price) order by i.created_at,i.id),'[]'::jsonb) into v_items
    from public.order_items i where i.order_id=v_order_id;
  update public.tourneo_order_sync_outbox set payload=payload||jsonb_build_object('items',v_items) where order_id=v_order_id;
  return new;
end $$;
drop trigger if exists tourneo_order_items_import_payload on public.order_items;
create trigger tourneo_order_items_import_payload after insert on public.order_items
  for each row execute function public.refresh_tourneo_order_import_items();

do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid='public.orders'::regclass and contype='c'
    and pg_get_constraintdef(oid) ilike '%status%' loop
    execute format('alter table public.orders drop constraint %I',c.conname);
  end loop;
end $$;
alter table public.orders add constraint orders_status_check check (status in
  ('pending','confirmed','preparing','shipped','not_delivered','completed','rejected','cancelled'));

create or replace function public.cali29_record_order_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_reason text; v_reserved record;
begin
  if new.status is distinct from old.status then
    if auth.uid() is not null and not ((select public.is_platform_admin()) or
      (select public.has_shop_role(new.shop_id,array['owner','admin','manager']::text[]))) then
      raise exception 'admin_required' using errcode='42501';
    end if;
    if not ((old.status='pending' and new.status in ('confirmed','rejected','cancelled')) or
      (old.status='confirmed' and new.status in ('preparing','rejected','cancelled')) or
      (old.status='preparing' and new.status in ('shipped','not_delivered','cancelled')) or
      (old.status='shipped' and new.status in ('completed','not_delivered','cancelled')) or
      (old.status='not_delivered' and new.status in ('preparing','shipped','cancelled'))) then
      raise exception 'invalid_status_transition' using errcode='22023';
    end if;
    insert into public.order_status_history(order_id,old_status,new_status,changed_by)
      values(new.id,old.status,new.status,auth.uid());
    if new.status in ('completed','cancelled','rejected') then
      v_reason:=case new.status when 'completed' then 'delivered' when 'rejected' then 'rejected' else 'cancelled' end;
      update public.order_chats set status='closed',close_reason=v_reason,closed_by=auth.uid(),closed_at=now(),updated_at=now()
        where order_id=new.id and status='open';
    end if;
    if new.status in ('cancelled','rejected') then
      for v_reserved in select id,product_id,stock_quantity from public.order_items
        where order_id=new.id and stock_quantity is not null and stock_released=false for update loop
        if v_reserved.product_id is not null then
          update public.inventory set quantity=quantity+v_reserved.stock_quantity,updated_at=now()
            where shop_id=new.shop_id and product_id=v_reserved.product_id;
        end if;
        update public.order_items set stock_released=true where id=v_reserved.id;
      end loop;
    end if;
    -- Chat creation is deliberately excluded here: only the trusted TOURNEO
    -- assignment sync opens a customer chat.
  end if;
  return new;
end $$;

-- Historical chats opened at validation are kept for their history, but closed
-- until an assignment sync opens them at the correct workflow stage.
update public.order_chats c set status='closed',close_reason='admin',closed_at=coalesce(c.closed_at,now()),updated_at=now()
where c.status='open' and c.tourneo_order_id is null;

create or replace function public.admin_update_cali29_order_status(p_order_id uuid,p_status text,p_note text default '')
returns text language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'tourneo_is_status_authority' using errcode='42501';
end $$;
revoke all on function public.admin_update_cali29_order_status(uuid,text,text) from public,anon,authenticated;

create or replace function public.apply_tourneo_order_status(
  p_reference text,p_status text,p_event_key text,p_tourneo_order_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order public.orders%rowtype; v_chat_id uuid; v_new_event boolean; v_notify_assignment boolean := false;
begin
  if nullif(btrim(p_reference),'') is null or nullif(btrim(p_event_key),'') is null then raise exception 'sync_identity_required' using errcode='22023'; end if;
  if p_status not in ('confirmed','preparing','shipped','not_delivered','completed','rejected','cancelled') then raise exception 'invalid_status' using errcode='22023'; end if;
  select * into v_order from public.orders where order_number=p_reference and shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid for update;
  if not found then raise exception 'cali29_order_not_found' using errcode='P0002'; end if;
  insert into public.tourneo_order_status_events(event_key,order_id,status)
    values(p_event_key,v_order.id,p_status) on conflict(event_key) do nothing;
  v_new_event:=found;
  if not v_new_event then return jsonb_build_object('order_id',v_order.id,'status',v_order.status,'duplicate',true); end if;
  if v_order.status is distinct from p_status then update public.orders set status=p_status,updated_at=now() where id=v_order.id; end if;
  if p_status='preparing' and v_order.customer_id is not null then
    select id into v_chat_id from public.order_chats where order_id=v_order.id for update;
    if found then
      select (status<>'open') or (v_order.status is distinct from p_status) into v_notify_assignment from public.order_chats where id=v_chat_id;
      update public.order_chats set tourneo_order_id=p_tourneo_order_id,tourneo_order_reference=p_reference,
        status='open',opened_at=coalesce(opened_at,now()),closed_by=null,closed_at=null,close_reason=null,updated_at=now()
        where id=v_chat_id;
    else
      insert into public.order_chats(order_id,tourneo_order_id,tourneo_order_reference,status,opened_by,opened_at)
        values(v_order.id,p_tourneo_order_id,p_reference,'open',null,now()) returning id into v_chat_id;
      v_notify_assignment:=true;
    end if;
    if v_notify_assignment then
      insert into public.order_chat_messages(chat_id,sender_role,sender_id,sender_name,body)
        values(v_chat_id,'system',v_order.customer_id,'CALI29','Ta commande est attribuée à un livreur. Tu peux maintenant échanger avec notre équipe ici.');
    end if;
  end if;
  return jsonb_build_object('order_id',v_order.id,'status',p_status,'duplicate',false,'chat_opened',v_chat_id is not null);
end $$;
revoke all on function public.apply_tourneo_order_status(text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.apply_tourneo_order_status(text,text,text,uuid) to service_role;

create or replace function public.send_order_chat_message(p_chat_id uuid,p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid := (select auth.uid()); v_message_id uuid; v_order public.orders%rowtype;
begin
  if v_user_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_body,'')),'') is null or char_length(btrim(p_body))>2000 then raise exception 'invalid_message' using errcode='22023'; end if;
  select o.* into v_order from public.order_chats c join public.orders o on o.id=c.order_id
    where c.id=p_chat_id and c.status='open' and o.status in ('confirmed','preparing','shipped','not_delivered') and o.customer_id=v_user_id;
  if not found then raise exception 'chat_not_available' using errcode='42501'; end if;
  insert into public.order_chat_messages(chat_id,sender_role,sender_id,sender_name,body)
    values(p_chat_id,'customer',v_user_id,left(coalesce(v_order.customer_name,'Client'),100),btrim(p_body)) returning id into v_message_id;
  insert into public.admin_notifications(shop_id,event_type,order_id,chat_id,title,body,dedupe_key)
    values(v_order.shop_id,'new_message',v_order.id,p_chat_id,'Nouveau message · '||v_order.order_number,left(btrim(p_body),180),'message:'||v_message_id::text)
    on conflict(dedupe_key) do nothing;
  return v_message_id;
end $$;
revoke all on function public.send_order_chat_message(uuid,text) from public,anon;
grant execute on function public.send_order_chat_message(uuid,text) to authenticated;

create or replace function public.admin_send_order_chat_message(p_chat_id uuid,p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (select auth.uid()); v_id uuid;
begin
  if v_user is null or not exists(select 1 from public.order_chats c join public.orders o on o.id=c.order_id
    where c.id=p_chat_id and c.status='open' and o.status in ('confirmed','preparing','shipped','not_delivered') and
      ((select public.is_platform_admin()) or (select public.has_shop_role(o.shop_id,array['owner','admin','manager']::text[])))) then
    raise exception 'chat_not_available' using errcode='42501';
  end if;
  if nullif(btrim(coalesce(p_body,'')),'') is null or char_length(btrim(p_body))>2000 then raise exception 'invalid_message' using errcode='22023'; end if;
  insert into public.order_chat_messages(chat_id,sender_role,sender_id,sender_name,body)
    values(p_chat_id,'admin',v_user,left(coalesce((select first_name||' '||last_name from public.profiles where id=v_user),'Équipe CALI29'),100),btrim(p_body)) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.admin_send_order_chat_message(uuid,text) from public,anon;
grant execute on function public.admin_send_order_chat_message(uuid,text) to authenticated;

notify pgrst,'reload schema';
commit;
