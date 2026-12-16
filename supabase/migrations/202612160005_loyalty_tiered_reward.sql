begin;

alter table public.cali29_loyalty_accounts
  add column if not exists legacy_cycle_spend_cents bigint not null default 0
  check (legacy_cycle_spend_cents >= 0);
alter table public.cali29_loyalty_redemptions
  drop constraint if exists cali29_loyalty_redemptions_discount_cents_check;
alter table public.cali29_loyalty_redemptions
  add constraint cali29_loyalty_redemptions_discount_cents_check check (discount_cents in (1000,2000));

-- Merchandise totals, before loyalty discounts and delivery fees, grouped in cards of ten.
create or replace function public._cali29_loyalty_cycle_cents(p_user_id uuid,p_milestone integer)
returns bigint language sql stable security definer set search_path='' as $$
  with account as (
    select coalesce(max(legacy_order_count),0) as n,
      coalesce(max(legacy_cycle_spend_cents),0) as cents
    from public.cali29_loyalty_accounts
    where shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and user_id=p_user_id
  ), numbered as (
    select row_number() over(order by o.created_at,o.id) + a.n as n,
      round(coalesce(o.subtotal,0)*100)::bigint as cents
    from public.orders o cross join account a
    where o.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid
      and o.customer_id=p_user_id and o.status='completed'
  )
  select coalesce((select sum(cents) from numbered where n between (p_milestone-1)*10+1 and p_milestone*10),0)::bigint
    + coalesce((select case when n>0 and (n+9)/10=p_milestone then cents else 0 end from account),0);
$$;
revoke all on function public._cali29_loyalty_cycle_cents(uuid,integer) from public,anon,authenticated;
grant execute on function public._cali29_loyalty_cycle_cents(uuid,integer) to service_role;

create or replace function public._cali29_loyalty_snapshot(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_legacy integer; v_completed integer; v_total integer; v_earned integer;
  v_milestone integer; v_reserved boolean; v_spend bigint := 0;
begin
  select coalesce(max(legacy_order_count),0) into v_legacy from public.cali29_loyalty_accounts
  where shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and user_id=p_user_id;
  select count(*)::integer into v_completed from public.orders
  where shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and customer_id=p_user_id and status='completed';
  v_total:=v_legacy+v_completed;
  v_earned:=floor((v_total+1)::numeric/10)::integer;
  select exists(select 1 from public.cali29_loyalty_redemptions
    where shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and user_id=p_user_id and status='reserved') into v_reserved;
  select g.n into v_milestone from generate_series(1,v_earned) g(n)
  where not exists(select 1 from public.cali29_loyalty_redemptions r
    where r.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and r.user_id=p_user_id
      and r.milestone=g.n and r.status in ('reserved','used'))
  order by g.n limit 1;
  if v_milestone is not null then
    v_spend:=public._cali29_loyalty_cycle_cents(p_user_id,v_milestone);
  end if;
  return jsonb_build_object('legacy_order_count',v_legacy,'completed_order_count',v_completed,
    'total_order_count',v_total,'progress_count',case when v_milestone is not null or v_reserved then 10 else mod(v_total,10) end,
    'orders_remaining',case when v_milestone is not null or v_reserved then 0 else 10-mod(v_total,10) end,
    'reward_amount_cents',case when v_spend>=80000 then 2000 else 1000 end,
    'eligible_next_order',v_milestone is not null,'available_reward_milestone',v_milestone,'reward_reserved',v_reserved,
    'legacy_cycle_spend_cents',coalesce((select legacy_cycle_spend_cents from public.cali29_loyalty_accounts
      where shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and user_id=p_user_id),0));
end;
$$;

create or replace function public._cali29_loyalty_quote(p_user_id uuid,p_subtotal numeric)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb; m integer; n integer; cents bigint;
begin
  if p_subtotal is null or p_subtotal<0 then raise exception 'invalid_subtotal' using errcode='22023'; end if;
  s:=public._cali29_loyalty_snapshot(p_user_id);
  m:=(s->>'available_reward_milestone')::integer;
  n:=(s->>'total_order_count')::integer;
  if m is null then return s; end if;
  cents:=public._cali29_loyalty_cycle_cents(p_user_id,m);
  if n=m*10-1 then cents:=cents+round(p_subtotal*100)::bigint; end if;
  return s || jsonb_build_object('reward_amount_cents',case when cents>=80000 then 2000 else 1000 end);
end;
$$;
revoke all on function public._cali29_loyalty_quote(uuid,numeric) from public,anon,authenticated;
grant execute on function public._cali29_loyalty_quote(uuid,numeric) to service_role;
create or replace function public.customer_loyalty_quote(p_subtotal numeric)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='42501'; end if;
  return public._cali29_loyalty_quote(auth.uid(),p_subtotal);
end;
$$;
revoke all on function public.customer_loyalty_quote(numeric) from public,anon;
grant execute on function public.customer_loyalty_quote(numeric) to authenticated;

create or replace function public.admin_set_customer_loyalty_credit_with_spend(p_user_id uuid,p_legacy_order_count integer,p_legacy_cycle_spend_cents bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_legacy_cycle_spend_cents is null or p_legacy_cycle_spend_cents<0 or (p_legacy_order_count=0 and p_legacy_cycle_spend_cents<>0) then
    raise exception 'invalid_legacy_spend' using errcode='22023';
  end if;
  perform public.admin_set_customer_loyalty_credit(p_user_id,p_legacy_order_count);
  update public.cali29_loyalty_accounts set legacy_cycle_spend_cents=p_legacy_cycle_spend_cents
  where shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and user_id=p_user_id;
  return public._cali29_loyalty_snapshot(p_user_id);
end;
$$;
revoke all on function public.admin_set_customer_loyalty_credit_with_spend(uuid,integer,bigint) from public,anon;
grant execute on function public.admin_set_customer_loyalty_credit_with_spend(uuid,integer,bigint) to authenticated;

create or replace function public.enregistrer_commande_cali29_v2(
  p_idempotency_key uuid,p_customer_id uuid,p_customer_name text,p_customer_email text,p_customer_phone text,
  p_delivery_method_id uuid,p_delivery_method_name text,p_delivery_address jsonb,p_subtotal numeric,
  p_delivery_fee numeric,p_discount numeric,p_total numeric,p_items jsonb,p_loyalty_milestone integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_order public.orders%rowtype; v_result jsonb; v_quote jsonb; v_reward integer;
begin
  select * into v_order from public.orders where idempotency_key=p_idempotency_key for update;
  if found then return jsonb_build_object('id',v_order.id,'order_id',v_order.id,'order_number',v_order.order_number,'duplicate',true); end if;
  if p_loyalty_milestone is not null then
    if p_customer_id is null or p_loyalty_milestone<=0 then raise exception 'invalid_loyalty_reward' using errcode='22023'; end if;
    insert into public.cali29_loyalty_accounts(shop_id,user_id)
    values('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid,p_customer_id) on conflict(shop_id,user_id) do nothing;
    perform 1 from public.cali29_loyalty_accounts
    where shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and user_id=p_customer_id for update;
    v_quote:=public._cali29_loyalty_quote(p_customer_id,p_subtotal);
    v_reward:=(v_quote->>'reward_amount_cents')::integer;
    if not coalesce((v_quote->>'eligible_next_order')::boolean,false)
       or (v_quote->>'available_reward_milestone')::integer is distinct from p_loyalty_milestone
       or round(p_discount*100) is distinct from v_reward::numeric then
      raise exception 'loyalty_reward_no_longer_available' using errcode='23514';
    end if;
  end if;
  v_result:=public.enregistrer_commande_cali29_v2(
    p_idempotency_key,p_customer_id,p_customer_name,p_customer_email,p_customer_phone,
    p_delivery_method_id,p_delivery_method_name,p_delivery_address,p_subtotal,p_delivery_fee,p_discount,p_total,p_items);
  if p_loyalty_milestone is not null and not coalesce((v_result->>'duplicate')::boolean,false) then
    insert into public.cali29_loyalty_redemptions(shop_id,user_id,milestone,order_id,discount_cents,status)
    values('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid,p_customer_id,p_loyalty_milestone,(v_result->>'id')::uuid,v_reward,'reserved');
  end if;
  return v_result;
end;
$$;
revoke all on function public.enregistrer_commande_cali29_v2(uuid,uuid,text,text,text,uuid,text,jsonb,numeric,numeric,numeric,numeric,jsonb,integer) from public,anon,authenticated;
grant execute on function public.enregistrer_commande_cali29_v2(uuid,uuid,text,text,text,uuid,text,jsonb,numeric,numeric,numeric,numeric,jsonb,integer) to service_role;
notify pgrst,'reload schema';
commit;
