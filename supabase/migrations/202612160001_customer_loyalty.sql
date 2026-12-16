begin;

create table if not exists public.cali29_loyalty_accounts (
  shop_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  legacy_order_count integer not null default 0 check (legacy_order_count between 0 and 100000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id),
  primary key (shop_id,user_id)
);

create table if not exists public.cali29_loyalty_redemptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  milestone integer not null check (milestone > 0),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  discount_cents integer not null default 1000 check (discount_cents = 1000),
  status text not null default 'reserved' check (status in ('reserved','used','released')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists cali29_loyalty_redemptions_once_idx
  on public.cali29_loyalty_redemptions(shop_id,user_id,milestone) where status in ('reserved','used');
create index if not exists cali29_loyalty_redemptions_user_idx
  on public.cali29_loyalty_redemptions(shop_id,user_id,status,milestone);

alter table public.cali29_loyalty_accounts enable row level security;
alter table public.cali29_loyalty_redemptions enable row level security;
revoke all on public.cali29_loyalty_accounts,public.cali29_loyalty_redemptions from public,anon,authenticated;
grant select,insert,update on public.cali29_loyalty_accounts,public.cali29_loyalty_redemptions to service_role;

create or replace function public._cali29_loyalty_snapshot(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_legacy integer := 0;
  v_completed integer := 0;
  v_total integer := 0;
  v_earned integer := 0;
  v_available_milestone integer;
  v_reserved boolean := false;
begin
  select a.legacy_order_count into v_legacy
  from public.cali29_loyalty_accounts a
  where a.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and a.user_id=p_user_id;
  v_legacy := coalesce(v_legacy,0);
  select count(*)::integer into v_completed
  from public.orders o
  where o.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid
    and o.customer_id=p_user_id and o.status='completed';
  v_total := v_legacy+v_completed;
  v_earned := floor((v_total+1)::numeric/10)::integer;
  select exists(select 1 from public.cali29_loyalty_redemptions r
    where r.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and r.user_id=p_user_id and r.status='reserved')
    into v_reserved;
  select g.milestone into v_available_milestone
  from generate_series(1,v_earned) as g(milestone)
  where not exists(select 1 from public.cali29_loyalty_redemptions r
    where r.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and r.user_id=p_user_id
      and r.milestone=g.milestone and r.status in ('reserved','used'))
  order by g.milestone limit 1;
  return jsonb_build_object(
    'legacy_order_count',v_legacy,'completed_order_count',v_completed,'total_order_count',v_total,
    'progress_count',case when v_available_milestone is not null or v_reserved then 10 else mod(v_total,10) end,
    'orders_remaining',case when v_available_milestone is not null or v_reserved then 0 else 10-mod(v_total,10) end,
    'reward_amount_cents',1000,'eligible_next_order',v_available_milestone is not null,
    'available_reward_milestone',v_available_milestone,'reward_reserved',v_reserved
  );
end;
$$;
revoke all on function public._cali29_loyalty_snapshot(uuid) from public,anon,authenticated;
grant execute on function public._cali29_loyalty_snapshot(uuid) to service_role;

create or replace function public.customer_loyalty_progress()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'authentication_required' using errcode='42501'; end if;
  return public._cali29_loyalty_snapshot(v_user);
end;
$$;
revoke all on function public.customer_loyalty_progress() from public,anon;
grant execute on function public.customer_loyalty_progress() to authenticated;

create or replace function public.admin_customer_loyalty_snapshot(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not (public.is_platform_admin() or public.has_shop_role(
    '5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid,array['owner','admin','manager']::text[])) then
    raise exception 'admin_required' using errcode='42501';
  end if;
  if not exists(select 1 from public.profiles p where p.id=p_user_id) then
    raise exception 'customer_not_found' using errcode='22023';
  end if;
  return public._cali29_loyalty_snapshot(p_user_id);
end;
$$;
revoke all on function public.admin_customer_loyalty_snapshot(uuid) from public,anon;
grant execute on function public.admin_customer_loyalty_snapshot(uuid) to authenticated;

create or replace function public.admin_set_customer_loyalty_credit(p_user_id uuid,p_legacy_order_count integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_snapshot jsonb;
  v_completed integer;
  v_used_milestone integer;
begin
  if auth.uid() is null or not (public.is_platform_admin() or public.has_shop_role(
    '5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid,array['owner','admin','manager']::text[])) then
    raise exception 'admin_required' using errcode='42501';
  end if;
  if p_user_id is null or p_legacy_order_count is null or p_legacy_order_count not between 0 and 100000 then
    raise exception 'invalid_loyalty_order_count' using errcode='22023';
  end if;
  if not exists(select 1 from public.profiles p where p.id=p_user_id) then
    raise exception 'customer_not_found' using errcode='22023';
  end if;
  select count(*)::integer into v_completed from public.orders o
    where o.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and o.customer_id=p_user_id and o.status='completed';
  select coalesce(max(r.milestone)*10,0) into v_used_milestone from public.cali29_loyalty_redemptions r
    where r.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and r.user_id=p_user_id and r.status='used';
  if p_legacy_order_count+v_completed<v_used_milestone then
    raise exception 'loyalty_count_below_rewards_used' using errcode='23514';
  end if;
  insert into public.cali29_loyalty_accounts(shop_id,user_id,legacy_order_count,updated_at,updated_by)
  values('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid,p_user_id,p_legacy_order_count,now(),auth.uid())
  on conflict(shop_id,user_id) do update set legacy_order_count=excluded.legacy_order_count,updated_at=now(),updated_by=auth.uid();
  v_snapshot := public._cali29_loyalty_snapshot(p_user_id);
  return v_snapshot;
end;
$$;
revoke all on function public.admin_set_customer_loyalty_credit(uuid,integer) from public,anon;
grant execute on function public.admin_set_customer_loyalty_credit(uuid,integer) to authenticated;

create or replace function public.sync_cali29_loyalty_redemption_status()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='completed' then
    update public.cali29_loyalty_redemptions set status='used',updated_at=now()
    where order_id=new.id and status='reserved';
  elsif new.status in ('cancelled','rejected') then
    update public.cali29_loyalty_redemptions set status='released',updated_at=now()
    where order_id=new.id and status='reserved';
  end if;
  return new;
end;
$$;
revoke all on function public.sync_cali29_loyalty_redemption_status() from public,anon,authenticated;
drop trigger if exists sync_cali29_loyalty_redemption_status on public.orders;
create trigger sync_cali29_loyalty_redemption_status after update of status on public.orders
for each row when (old.status is distinct from new.status)
execute function public.sync_cali29_loyalty_redemption_status();

-- Wrap the existing stock-safe order transaction and reserve its reward atomically.
create or replace function public.enregistrer_commande_cali29_v2(
  p_idempotency_key uuid,p_customer_id uuid,p_customer_name text,p_customer_email text,p_customer_phone text,
  p_delivery_method_id uuid,p_delivery_method_name text,p_delivery_address jsonb,p_subtotal numeric,
  p_delivery_fee numeric,p_discount numeric,p_total numeric,p_items jsonb,p_loyalty_milestone integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_order public.orders%rowtype;
  v_result jsonb;
  v_legacy integer := 0;
  v_completed integer := 0;
  v_earned integer := 0;
  v_expected_milestone integer;
begin
  select * into v_order from public.orders where idempotency_key=p_idempotency_key for update;
  if found then return jsonb_build_object('id',v_order.id,'order_id',v_order.id,'order_number',v_order.order_number,'duplicate',true); end if;
  if p_loyalty_milestone is not null then
    if p_customer_id is null or p_loyalty_milestone<=0 or p_discount<10 then
      raise exception 'invalid_loyalty_reward' using errcode='22023';
    end if;
    insert into public.cali29_loyalty_accounts(shop_id,user_id)
    values('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid,p_customer_id) on conflict(shop_id,user_id) do nothing;
    select a.legacy_order_count into v_legacy from public.cali29_loyalty_accounts a
    where a.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and a.user_id=p_customer_id for update;
    select count(*)::integer into v_completed from public.orders o
    where o.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and o.customer_id=p_customer_id and o.status='completed';
    v_earned := floor((coalesce(v_legacy,0)+v_completed+1)::numeric/10)::integer;
    select g.milestone into v_expected_milestone from generate_series(1,v_earned) as g(milestone)
    where not exists(select 1 from public.cali29_loyalty_redemptions r
      where r.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and r.user_id=p_customer_id
        and r.milestone=g.milestone and r.status in ('reserved','used'))
    order by g.milestone limit 1;
    if v_expected_milestone is null or v_expected_milestone<>p_loyalty_milestone then
      raise exception 'loyalty_reward_no_longer_available' using errcode='23514';
    end if;
  end if;

  v_result := public.enregistrer_commande_cali29_v2(
    p_idempotency_key,p_customer_id,p_customer_name,p_customer_email,p_customer_phone,
    p_delivery_method_id,p_delivery_method_name,p_delivery_address,p_subtotal,p_delivery_fee,p_discount,p_total,p_items
  );
  if p_loyalty_milestone is not null and coalesce((v_result->>'duplicate')::boolean,false)=false then
    insert into public.cali29_loyalty_redemptions(shop_id,user_id,milestone,order_id,discount_cents,status)
    values('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid,p_customer_id,p_loyalty_milestone,(v_result->>'id')::uuid,1000,'reserved');
  end if;
  return v_result;
end;
$$;
revoke all on function public.enregistrer_commande_cali29_v2(uuid,uuid,text,text,text,uuid,text,jsonb,numeric,numeric,numeric,numeric,jsonb,integer) from public,anon,authenticated;
grant execute on function public.enregistrer_commande_cali29_v2(uuid,uuid,text,text,text,uuid,text,jsonb,numeric,numeric,numeric,numeric,jsonb,integer) to service_role;

notify pgrst,'reload schema';
commit;
