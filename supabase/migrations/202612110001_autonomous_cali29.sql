-- CALI29 autonomous order, notification, chat and FAQ foundation.
-- Additive and repeatable: keeps existing orders and existing TOURNEO bridge rows.

create sequence if not exists public.cali29_order_number_seq;

do $$
declare v_max bigint;
begin
  select coalesce(max((regexp_match(order_number, '^CALI-([0-9]+)$'))[1]::bigint), 0)
    into v_max from public.orders;
  if v_max > 0 then
    perform setval('public.cali29_order_number_seq', v_max, true);
  end if;
end $$;

alter table public.orders
  add column if not exists idempotency_key uuid,
  add column if not exists guest_access_token_hash text;
alter table public.order_items
  add column if not exists stock_quantity numeric(12,3),
  add column if not exists stock_released boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid='public.order_items'::regclass and conname='order_items_stock_quantity_check') then
    alter table public.order_items add constraint order_items_stock_quantity_check
      check (stock_quantity is null or stock_quantity > 0);
  end if;
end $$;
create unique index if not exists orders_idempotency_key_unique
  on public.orders(idempotency_key) where idempotency_key is not null;

-- Keep the existing status vocabulary while allowing the requested refusal state.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.orders'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
      and pg_get_constraintdef(oid) ilike '%cancelled%'
  loop
    execute format('alter table public.orders drop constraint %I', c.conname);
  end loop;
end $$;
update public.orders set status='preparing' where status='ready';
update public.orders set status='shipped' where status='delivering';
alter table public.orders add constraint orders_status_check
  check (status in ('pending','confirmed','preparing','shipped','completed','rejected','cancelled'));

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  old_status text,
  new_status text not null,
  changed_by uuid,
  changed_at timestamptz not null default now(),
  note text not null default ''
);
create index if not exists order_status_history_order_date_idx
  on public.order_status_history(order_id, changed_at desc);
alter table public.order_status_history enable row level security;
revoke all on public.order_status_history from anon, authenticated;
grant select on public.order_status_history to authenticated;
drop policy if exists order_status_history_admin_read on public.order_status_history;
create policy order_status_history_admin_read on public.order_status_history
  for select to authenticated using (
    (select public.is_platform_admin()) or exists (
      select 1 from public.orders o where o.id = order_id
        and (select public.has_shop_role(o.shop_id, array['owner','admin','manager']::text[]))
    )
  );

drop policy if exists cali29_orders_admin_read on public.orders;
create policy cali29_orders_admin_read on public.orders for select to authenticated using (
  (select public.is_platform_admin()) or
  (select public.has_shop_role(shop_id, array['owner','admin','manager']::text[]))
);
drop policy if exists cali29_order_items_admin_read on public.order_items;
create policy cali29_order_items_admin_read on public.order_items for select to authenticated using (
  (select public.is_platform_admin()) or exists(select 1 from public.orders o where o.id=order_id and
    (select public.has_shop_role(o.shop_id,array['owner','admin','manager']::text[])))
);

create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  event_type text not null check (event_type in ('new_order','new_message')),
  order_id uuid references public.orders(id) on delete cascade,
  chat_id uuid references public.order_chats(id) on delete cascade,
  title text not null,
  body text not null default '',
  created_at timestamptz not null default now(),
  read_at timestamptz,
  dedupe_key text not null unique
);
create index if not exists admin_notifications_shop_unread_idx
  on public.admin_notifications(shop_id, created_at desc) where read_at is null;
alter table public.admin_notifications enable row level security;
revoke all on public.admin_notifications from anon, authenticated;
grant select, update on public.admin_notifications to authenticated;
drop policy if exists admin_notifications_admin_access on public.admin_notifications;
create policy admin_notifications_admin_access on public.admin_notifications
  for all to authenticated using (
    (select public.is_platform_admin()) or
    (select public.has_shop_role(shop_id, array['owner','admin','manager']::text[]))
  ) with check (
    (select public.is_platform_admin()) or
    (select public.has_shop_role(shop_id, array['owner','admin','manager']::text[]))
  );

create table if not exists public.faq_entries (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  question text not null,
  answer text not null,
  keywords text[] not null default '{}',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists faq_entries_shop_question_unique on public.faq_entries(shop_id, question);
create index if not exists faq_entries_shop_sort_idx on public.faq_entries(shop_id, sort_order);
alter table public.faq_entries enable row level security;
grant select, insert, update, delete on public.faq_entries to anon, authenticated;
drop policy if exists faq_entries_public_read on public.faq_entries;
create policy faq_entries_public_read on public.faq_entries for select to anon, authenticated
  using (shop_id = '5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and is_active);
drop policy if exists faq_entries_admin_manage on public.faq_entries;
create policy faq_entries_admin_manage on public.faq_entries for all to authenticated
  using ((select public.is_platform_admin()) or
    (select public.has_shop_role(shop_id, array['owner','admin','manager']::text[])))
  with check ((select public.is_platform_admin()) or
    (select public.has_shop_role(shop_id, array['owner','admin','manager']::text[])));

create table if not exists public.cali29_discount_codes (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  code text not null,
  discount_type text not null default 'percentage' check (discount_type in ('percentage','fixed')),
  discount_value numeric(10,2) not null check (discount_value > 0),
  minimum_subtotal numeric(10,2) not null default 0 check (minimum_subtotal >= 0),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(shop_id, code)
);
alter table public.cali29_discount_codes enable row level security;
revoke all on public.cali29_discount_codes from anon, authenticated;
grant select on public.cali29_discount_codes to anon, authenticated;
grant insert, update, delete on public.cali29_discount_codes to authenticated;
drop policy if exists cali29_discounts_public_read on public.cali29_discount_codes;
create policy cali29_discounts_public_read on public.cali29_discount_codes for select to anon, authenticated
  using (shop_id = '5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and is_active);
drop policy if exists cali29_discounts_admin_manage on public.cali29_discount_codes;
create policy cali29_discounts_admin_manage on public.cali29_discount_codes for all to authenticated
  using ((select public.is_platform_admin()) or
    (select public.has_shop_role(shop_id, array['owner','admin','manager']::text[])))
  with check ((select public.is_platform_admin()) or
    (select public.has_shop_role(shop_id, array['owner','admin','manager']::text[])));
insert into public.cali29_discount_codes(shop_id, code, discount_type, discount_value, is_active)
values ('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc', 'BIENVENUE10', 'percentage', 10, true)
on conflict (shop_id, code) do nothing;

-- Expose the real, existing minimum rule as editable shop configuration.
update public.shop_settings
set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object(
  'minimum_order_by_city', coalesce(settings->'minimum_order_by_city', '{}'::jsonb)
    || jsonb_build_object('brest', coalesce(settings->'minimum_order_by_city'->'brest', '30'::jsonb))
), updated_at = now()
where shop_id = '5a2d6373-8f06-4fb9-ac90-a87d237a8cbc';

-- Expose only the public minimum-order rules, not the rest of shop settings.
create or replace function public.cali29_public_delivery_minimums()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select s.settings->'minimum_order_by_city'
    from public.shop_settings s
    where s.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid), '{}'::jsonb)
$$;
revoke all on function public.cali29_public_delivery_minimums() from public, anon, authenticated;
grant execute on function public.cali29_public_delivery_minimums() to anon, authenticated;

-- Existing chat rows continue to map to TOURNEO. CALI-only chats have no TOURNEO ids.
alter table public.order_chats alter column tourneo_order_id drop not null;
alter table public.order_chats alter column tourneo_order_reference drop not null;
alter table public.order_chats alter column opened_by drop not null;
alter table public.order_chats add column if not exists customer_last_read_at timestamptz;
alter table public.order_chats add column if not exists admin_last_read_at timestamptz;
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.order_chats'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%close_reason%'
  loop execute format('alter table public.order_chats drop constraint %I', c.conname); end loop;
  for c in select conname from pg_constraint
    where conrelid = 'public.order_chat_messages'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%sender_role%'
  loop execute format('alter table public.order_chat_messages drop constraint %I', c.conname); end loop;
end $$;
alter table public.order_chats add constraint order_chats_close_reason_check
  check (close_reason is null or close_reason in ('delivered','cancelled','rejected','admin'));
alter table public.order_chat_messages add constraint order_chat_messages_sender_role_check
  check (sender_role in ('customer','driver','admin','system'));

-- Transactional idempotent order write. Only the server-side service role may call it.
create or replace function public.enregistrer_commande_cali29_v2(
  p_idempotency_key uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_method_id uuid,
  p_delivery_method_name text,
  p_delivery_address jsonb,
  p_subtotal numeric,
  p_delivery_fee numeric,
  p_discount numeric,
  p_total numeric,
  p_items jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_reference text;
  v_item jsonb;
  v_product_id uuid;
  v_tracks_stock boolean;
  v_stock_quantity numeric(12,3);
  v_stock_available numeric(12,3);
begin
  if p_idempotency_key is null then raise exception 'idempotency_key_required' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_customer_name,'')), '') is null then raise exception 'customer_name_required' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_customer_phone,'')), '') is null then raise exception 'customer_phone_required' using errcode = '22023'; end if;
  if jsonb_typeof(p_delivery_address) <> 'object' or
     nullif(btrim(p_delivery_address->>'adresse'),'') is null or
     nullif(btrim(p_delivery_address->>'codePostal'),'') is null or
     nullif(btrim(p_delivery_address->>'ville'),'') is null then
    raise exception 'delivery_address_required' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  if p_subtotal < 0 or p_delivery_fee < 0 or p_discount < 0 or p_total < 0 then
    raise exception 'invalid_totals' using errcode = '22023';
  end if;

  select * into v_order from public.orders where idempotency_key = p_idempotency_key for update;
  if found then return jsonb_build_object('id', v_order.id, 'order_id', v_order.id,
    'order_number', v_order.order_number, 'duplicate', true); end if;

  loop
    v_reference := 'CALI-' || lpad(nextval('public.cali29_order_number_seq')::text, 5, '0');
    exit when not exists (select 1 from public.orders where order_number = v_reference);
  end loop;

  insert into public.orders(shop_id, customer_id, order_number, status, payment_status,
    customer_name, customer_email, customer_phone, delivery_method_id, delivery_method_name, delivery_address,
    subtotal, delivery_fee, discount, total, idempotency_key)
  values ('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc', p_customer_id, v_reference,
    'pending', 'pending', left(btrim(p_customer_name),160), nullif(btrim(p_customer_email),''),
    left(btrim(p_customer_phone),40), p_delivery_method_id, nullif(btrim(p_delivery_method_name),''), p_delivery_address,
    round(p_subtotal,2), round(p_delivery_fee,2), round(p_discount,2), round(p_total,2), p_idempotency_key)
  returning * into v_order;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if nullif(v_item->>'product_id','') is null or
       nullif(btrim(coalesce(v_item->>'product_name','')),'') is null or
       coalesce((v_item->>'quantity')::integer,0) not between 1 and 100 or
       coalesce((v_item->>'unit_price')::numeric,-1) < 0 or
       coalesce((v_item->>'total_price')::numeric,-1) < 0 then
      raise exception 'invalid_item' using errcode = '22023';
    end if;
    v_product_id := (v_item->>'product_id')::uuid;
    select p.track_stock into v_tracks_stock from public.products p
      where p.id=v_product_id and p.shop_id=v_order.shop_id and p.status='published'
      for update;
    if not found then raise exception 'product_unavailable' using errcode='22023'; end if;
    v_stock_quantity := null;
    if coalesce(v_tracks_stock,false) then
      v_stock_quantity := nullif(v_item->>'stock_quantity','')::numeric;
      if v_stock_quantity is null or v_stock_quantity <= 0 then
        raise exception 'invalid_stock_quantity' using errcode='22023';
      end if;
      select i.quantity into v_stock_available from public.inventory i
        where i.shop_id=v_order.shop_id and i.product_id=v_product_id for update;
      if not found or v_stock_quantity > v_stock_available then
        raise exception 'insufficient_stock' using errcode='22023';
      end if;
      update public.inventory set quantity=quantity-v_stock_quantity, updated_at=now()
        where shop_id=v_order.shop_id and product_id=v_product_id;
    end if;
    insert into public.order_items(order_id, product_id, product_name, product_description,
      quantity, unit_price, total_price, stock_quantity)
    values (v_order.id, v_product_id,
      left(v_item->>'product_name',200), left(coalesce(v_item->>'product_description',''),300),
      (v_item->>'quantity')::integer, round((v_item->>'unit_price')::numeric,2),
      round((v_item->>'total_price')::numeric,2), v_stock_quantity);
  end loop;

  return jsonb_build_object('id', v_order.id, 'order_id', v_order.id,
    'order_number', v_order.order_number, 'duplicate', false);
exception when unique_violation then
  select * into v_order from public.orders where idempotency_key = p_idempotency_key;
  if found then return jsonb_build_object('id', v_order.id, 'order_id', v_order.id,
    'order_number', v_order.order_number, 'duplicate', true); end if;
  raise;
end;
$$;
revoke all on function public.enregistrer_commande_cali29_v2(uuid,uuid,text,text,text,uuid,text,jsonb,numeric,numeric,numeric,numeric,jsonb) from public, anon, authenticated;
grant execute on function public.enregistrer_commande_cali29_v2(uuid,uuid,text,text,text,uuid,text,jsonb,numeric,numeric,numeric,numeric,jsonb) to service_role;

create or replace function public.cali29_record_order_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_reason text;
  v_reserved record;
begin
  if new.status is distinct from old.status then
    if auth.uid() is not null and not (
      (select public.is_platform_admin()) or
      (select public.has_shop_role(new.shop_id, array['owner','admin','manager']::text[]))
    ) then raise exception 'admin_required' using errcode = '42501'; end if;

    if not (
      (old.status = 'pending' and new.status in ('confirmed','rejected','cancelled')) or
      (old.status = 'confirmed' and new.status in ('preparing','rejected','cancelled')) or
      (old.status = 'preparing' and new.status in ('shipped','cancelled')) or
      (old.status = 'shipped' and new.status in ('completed','cancelled')) or
      (old.status = new.status)
    ) then raise exception 'invalid_status_transition' using errcode = '22023'; end if;

    insert into public.order_status_history(order_id, old_status, new_status, changed_by)
    values (new.id, old.status, new.status, auth.uid());

    if new.status in ('completed','cancelled','rejected') then
      v_reason := case new.status when 'completed' then 'delivered' when 'rejected' then 'rejected' else 'cancelled' end;
      update public.order_chats set status='closed', close_reason=v_reason,
        closed_by=auth.uid(), closed_at=now(), updated_at=now()
      where order_id=new.id and status='open';
    end if;

    if new.status in ('cancelled','rejected') then
      for v_reserved in select id, product_id, stock_quantity from public.order_items
        where order_id=new.id and stock_quantity is not null and stock_released=false for update
      loop
        if v_reserved.product_id is not null then
          update public.inventory set quantity=quantity+v_reserved.stock_quantity, updated_at=now()
            where shop_id=new.shop_id and product_id=v_reserved.product_id;
        end if;
        update public.order_items set stock_released=true where id=v_reserved.id;
      end loop;
    end if;

    if new.status = 'confirmed' and new.customer_id is not null then
      insert into public.order_chats(order_id, tourneo_order_id, tourneo_order_reference,
        status, opened_by, opened_at)
      values (new.id, null, null, 'open', auth.uid(), now())
      on conflict (order_id) do nothing;
      if not exists (select 1 from public.order_chat_messages m join public.order_chats c on c.id=m.chat_id
        where c.order_id=new.id) then
        insert into public.order_chat_messages(chat_id, sender_role, sender_id, sender_name, body)
        select c.id, 'system', new.customer_id, 'CALI29',
          'Votre commande a été validée par notre équipe. Vous pouvez désormais échanger avec nous directement depuis cette discussion.'
        from public.order_chats c where c.order_id=new.id;
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists cali29_order_status_lifecycle on public.orders;
create trigger cali29_order_status_lifecycle before update of status on public.orders
for each row execute function public.cali29_record_order_status();

create or replace function public.cali29_notify_new_order()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.order_status_history(order_id, old_status, new_status, changed_by)
  values (new.id, null, new.status, null);
  insert into public.admin_notifications(shop_id,event_type,order_id,title,body,dedupe_key)
  values (new.shop_id,'new_order',new.id,'Nouvelle commande '||new.order_number,
    new.customer_name||' · '||to_char(new.total,'FM999999990.00')||' €','order:'||new.id::text)
  on conflict (dedupe_key) do nothing;
  return new;
end $$;
drop trigger if exists cali29_notify_new_order_trigger on public.orders;
create trigger cali29_notify_new_order_trigger after insert on public.orders
for each row execute function public.cali29_notify_new_order();

create or replace function public.admin_update_cali29_order_status(p_order_id uuid, p_status text, p_note text default '')
returns text language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if auth.uid() is null or not (
    (select public.is_platform_admin()) or exists (
      select 1 from public.orders o where o.id=p_order_id and
        (select public.has_shop_role(o.shop_id,array['owner','admin','manager']::text[]))
    )
  ) then raise exception 'admin_required' using errcode='42501'; end if;
  if p_status not in ('pending','confirmed','preparing','shipped','completed','rejected','cancelled') then
    raise exception 'invalid_status' using errcode='22023'; end if;
  update public.orders set status=p_status, updated_at=now()
    where id=p_order_id returning status into v_status;
  if v_status is null then raise exception 'order_not_found' using errcode='P0002'; end if;
  return v_status;
end $$;
revoke all on function public.admin_update_cali29_order_status(uuid,text,text) from public, anon;
grant execute on function public.admin_update_cali29_order_status(uuid,text,text) to authenticated;

create or replace function public.send_order_chat_message(p_chat_id uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid := (select auth.uid()); v_message_id uuid; v_order public.orders%rowtype;
begin
  if v_user_id is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_body,'')),'') is null or char_length(btrim(p_body))>2000 then
    raise exception 'invalid_message' using errcode='22023'; end if;
  select o.* into v_order from public.order_chats c join public.orders o on o.id=c.order_id
    where c.id=p_chat_id and c.status='open' and o.status in ('confirmed','preparing','shipped') and o.customer_id=v_user_id;
  if not found then raise exception 'chat_not_available' using errcode='42501'; end if;
  insert into public.order_chat_messages(chat_id,sender_role,sender_id,sender_name,body)
    values(p_chat_id,'customer',v_user_id,left(coalesce(v_order.customer_name,'Client'),100),btrim(p_body)) returning id into v_message_id;
  insert into public.admin_notifications(shop_id,event_type,order_id,chat_id,title,body,dedupe_key)
    values(v_order.shop_id,'new_message',v_order.id,p_chat_id,'Nouveau message · '||v_order.order_number,
      left(btrim(p_body),180),'message:'||v_message_id::text) on conflict(dedupe_key) do nothing;
  return v_message_id;
end $$;
revoke all on function public.send_order_chat_message(uuid,text) from public, anon;
grant execute on function public.send_order_chat_message(uuid,text) to authenticated;

create or replace function public.admin_send_order_chat_message(p_chat_id uuid,p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (select auth.uid()); v_order public.orders%rowtype; v_id uuid;
begin
  if v_user is null or not exists(select 1 from public.order_chats c join public.orders o on o.id=c.order_id
    where c.id=p_chat_id and c.status='open' and o.status in ('confirmed','preparing','shipped') and
      ((select public.is_platform_admin()) or (select public.has_shop_role(o.shop_id,array['owner','admin','manager']::text[]))))
    then raise exception 'chat_not_available' using errcode='42501'; end if;
  if nullif(btrim(coalesce(p_body,'')),'') is null or char_length(btrim(p_body))>2000 then raise exception 'invalid_message' using errcode='22023'; end if;
  select o.* into v_order from public.order_chats c join public.orders o on o.id=c.order_id where c.id=p_chat_id;
  insert into public.order_chat_messages(chat_id,sender_role,sender_id,sender_name,body)
    values(p_chat_id,'admin',v_user,left(coalesce((select first_name||' '||last_name from public.profiles where id=v_user),'Équipe CALI29'),100),btrim(p_body)) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.admin_send_order_chat_message(uuid,text) from public, anon;
grant execute on function public.admin_send_order_chat_message(uuid,text) to authenticated;

create or replace function public.mark_order_chat_read(p_chat_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_order public.orders%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='42501'; end if;
  select o.* into v_order from public.order_chats c join public.orders o on o.id=c.order_id where c.id=p_chat_id;
  if not found then raise exception 'chat_not_found' using errcode='P0002'; end if;
  if v_order.customer_id=auth.uid() then
    update public.order_chats set customer_last_read_at=now() where id=p_chat_id;
  elsif (select public.is_platform_admin()) or (select public.has_shop_role(v_order.shop_id,array['owner','admin','manager']::text[])) then
    update public.order_chats set admin_last_read_at=now() where id=p_chat_id;
  else raise exception 'chat_forbidden' using errcode='42501'; end if;
end $$;
revoke all on function public.mark_order_chat_read(uuid) from public, anon;
grant execute on function public.mark_order_chat_read(uuid) to authenticated;

create or replace function public.admin_delete_order_chat(p_chat_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists(select 1 from public.order_chats c join public.orders o on o.id=c.order_id
    where c.id=p_chat_id and ((select public.is_platform_admin()) or
      (select public.has_shop_role(o.shop_id,array['owner','admin','manager']::text[]))))
    then raise exception 'admin_required' using errcode='42501'; end if;
  delete from public.order_chats where id=p_chat_id;
end $$;
revoke all on function public.admin_delete_order_chat(uuid) from public, anon;
grant execute on function public.admin_delete_order_chat(uuid) to authenticated;

create or replace function public.admin_close_order_chat(p_chat_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists(select 1 from public.order_chats c join public.orders o on o.id=c.order_id
    where c.id=p_chat_id and ((select public.is_platform_admin()) or
      (select public.has_shop_role(o.shop_id,array['owner','admin','manager']::text[]))))
    then raise exception 'admin_required' using errcode='42501'; end if;
  update public.order_chats set status='closed', close_reason='admin', closed_by=auth.uid(),
    closed_at=now(), updated_at=now() where id=p_chat_id and status='open';
end $$;
revoke all on function public.admin_close_order_chat(uuid) from public, anon;
grant execute on function public.admin_close_order_chat(uuid) to authenticated;

drop policy if exists order_chats_admin_read on public.order_chats;
create policy order_chats_admin_read on public.order_chats for select to authenticated using (
  (select public.is_platform_admin()) or exists(select 1 from public.orders o where o.id=order_id and
    (select public.has_shop_role(o.shop_id,array['owner','admin','manager']::text[])))
);
drop policy if exists order_chat_messages_admin_read on public.order_chat_messages;
create policy order_chat_messages_admin_read on public.order_chat_messages for select to authenticated using (
  (select public.is_platform_admin()) or exists(select 1 from public.order_chats c join public.orders o on o.id=c.order_id
    where c.id=chat_id and (select public.has_shop_role(o.shop_id,array['owner','admin','manager']::text[])))
);

do $$ begin alter publication supabase_realtime add table public.orders; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.admin_notifications; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.faq_entries; exception when duplicate_object then null; end $$;

insert into public.faq_entries(shop_id,question,answer,keywords,sort_order) values
('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc','Comment suivre ma commande ?','Connectez-vous à votre compte puis ouvrez Mes commandes. La référence de votre commande est indiquée dans votre historique.','{suivi,commande,reference,statut}',10),
('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc','Comment fonctionne la discussion ?','Une discussion privée apparaît dans votre espace client après validation de votre commande par l’équipe. Elle reste ouverte pendant le traitement de la commande.','{discussion,message,chat,équipe}',20),
('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc','Comment passer commande ?','Ajoutez les produits au panier, renseignez votre adresse puis validez. La commande est transmise à l’équipe et sa référence s’affiche après son enregistrement.','{commander,panier,achat,validation}',30),
('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc','Comment créer un compte ?','Ouvrez Mon compte depuis le menu de la boutique et suivez les étapes d’inscription. Un compte permet de retrouver vos commandes et d’utiliser les discussions.','{compte,inscription,connexion,client}',40)
on conflict (shop_id, question) do nothing;

-- Public storefront access to delivery minimums only; keep shop_settings private.
create or replace function public.cali29_public_delivery_minimums()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.settings->'minimum_order_by_city'
    from public.shop_settings s
    where s.shop_id = '5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid
  ), '{}'::jsonb);
$$;
revoke all on function public.cali29_public_delivery_minimums() from public;
grant execute on function public.cali29_public_delivery_minimums() to anon, authenticated;
