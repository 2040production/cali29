begin;
-- Historical cards retain their order count. Their reward is always 10 EUR.
-- Only complete cards started after the historical count qualify for 20 EUR.
create or replace function public._cali29_loyalty_cycle_cents(p_user_id uuid,p_milestone integer)
returns bigint language sql stable security definer set search_path='' as $$
  with account as (
    select coalesce(max(legacy_order_count),0) as n
    from public.cali29_loyalty_accounts
    where shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and user_id=p_user_id
  ), numbered as (
    select row_number() over(order by o.created_at,o.id) + a.n as n,
      round(coalesce(o.subtotal,0)*100)::bigint as cents
    from public.orders o cross join account a
    where o.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid
      and o.customer_id=p_user_id and o.status='completed'
  )
  select case when (p_milestone-1)*10 < (select n from account) then 0
    else coalesce((select sum(cents) from numbered where n between (p_milestone-1)*10+1 and p_milestone*10),0)::bigint end;
$$;
create or replace function public._cali29_loyalty_quote(p_user_id uuid,p_subtotal numeric)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb; m integer; n integer; legacy integer; cents bigint;
begin
  if p_subtotal is null or p_subtotal<0 then raise exception 'invalid_subtotal' using errcode='22023'; end if;
  s:=public._cali29_loyalty_snapshot(p_user_id);
  m:=(s->>'available_reward_milestone')::integer;
  n:=(s->>'total_order_count')::integer;
  legacy:=(s->>'legacy_order_count')::integer;
  if m is null then return s; end if;
  cents:=public._cali29_loyalty_cycle_cents(p_user_id,m);
  if n=m*10-1 and (m-1)*10>=legacy then cents:=cents+round(p_subtotal*100)::bigint; end if;
  return s || jsonb_build_object('reward_amount_cents',case when cents>=80000 then 2000 else 1000 end);
end;
$$;
notify pgrst,'reload schema';
commit;