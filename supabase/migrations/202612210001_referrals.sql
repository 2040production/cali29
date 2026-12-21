begin;
create schema if not exists cali29_referrals;
revoke all on schema cali29_referrals from public,anon,authenticated;
create table cali29_referrals.links(
 owner_id uuid primary key references auth.users(id) on delete cascade,
 code uuid not null unique default gen_random_uuid()
);
create table cali29_referrals.members(
 member_id uuid primary key references auth.users(id) on delete cascade,
 sponsor_id uuid not null references auth.users(id) on delete cascade,
 joined_at timestamptz not null default clock_timestamp(),
 check(member_id<>sponsor_id)
);
create index referral_sponsor on cali29_referrals.members(sponsor_id);
create table cali29_referrals.credits(
 order_id uuid primary key references public.orders(id) on delete cascade,
 member_id uuid not null unique references cali29_referrals.members(member_id) on delete cascade,
 awarded_at timestamptz not null default clock_timestamp()
);
revoke all on all tables in schema cali29_referrals from public,anon,authenticated;

create function cali29_referrals.delivery() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='completed' and new.payment_status::text is distinct from 'refunded'
 and new.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc' and new.total>0 then
   insert into cali29_referrals.credits(order_id,member_id)
    select new.id,m.member_id from cali29_referrals.members m
    where m.member_id=new.customer_id and new.created_at>=m.joined_at
    on conflict do nothing;
 else
   delete from cali29_referrals.credits where order_id=new.id;
 end if;
 return new;
end $$;
create trigger referral_delivered after insert or update of status,payment_status on public.orders
 for each row execute function cali29_referrals.delivery();

create function public.cali29_referral(p_action text default 'show',p_code uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); sponsor uuid;
begin
 if u is null then raise exception 'authentication_required' using errcode='42501';end if;
 if p_action='create' then
   insert into cali29_referrals.links(owner_id) values(u) on conflict(owner_id) do nothing;
 elsif p_action='revoke' then
   delete from cali29_referrals.links where owner_id=u and code=p_code;
 elsif p_action='accept' then
   -- Serialize the small signup graph so simultaneous cross-invitations cannot form a cycle.
   lock table cali29_referrals.members in share row exclusive mode;
   select owner_id into sponsor from cali29_referrals.links where code=p_code for share;
   if sponsor is null then raise exception 'invalid_link';end if;
   if sponsor=u then raise exception 'self_referral';end if;
   if exists(select from cali29_referrals.members where member_id=u) then raise exception 'already_linked';end if;
   if exists(select from public.orders where customer_id=u and shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc' and status not in ('cancelled','rejected'))
   or exists(select from public.cali29_loyalty_accounts where user_id=u and shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc' and legacy_order_count>0)
   then raise exception 'existing_customer';end if;
   if exists(with recursive ancestors(id) as (
     select sponsor union select m.sponsor_id from cali29_referrals.members m join ancestors a on a.id=m.member_id)
     select from ancestors where id=u) then raise exception 'referral_cycle';end if;
   insert into cali29_referrals.members(member_id,sponsor_id) values(u,sponsor);
 elsif p_action is distinct from 'show' then raise exception 'invalid_action';
 end if;
 return jsonb_build_object(
   'code',(select code from cali29_referrals.links where owner_id=u),
   'linked',exists(select from cali29_referrals.members where member_id=u),
   'members',(select count(*) from cali29_referrals.members where sponsor_id=u),
   'points',(select count(*) from cali29_referrals.credits c join cali29_referrals.members m using(member_id) where sponsor_id=u),
   'history',(select coalesce(jsonb_agg(d.awarded_at order by d.awarded_at desc),'[]'::jsonb) from (
     select c.awarded_at from cali29_referrals.credits c join cali29_referrals.members m using(member_id)
     where sponsor_id=u order by c.awarded_at desc limit 20) d));
end $$;
revoke all on function public.cali29_referral(text,uuid) from public,anon;
grant execute on function public.cali29_referral(text,uuid) to authenticated;
create or replace function public._cali29_loyalty_cycle_cents(p_user_id uuid,p_milestone integer)
returns bigint language sql stable security definer set search_path='' as $$
  with account as (
    select coalesce(max(legacy_order_count),0) as n
    from public.cali29_loyalty_accounts
    where shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and user_id=p_user_id
  ), entries as (
    select o.created_at as at_time,o.id,round(coalesce(o.subtotal,0)*100)::bigint as cents
    from public.orders o where o.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'
      and o.customer_id=p_user_id and o.status='completed'
    union all
    select c.awarded_at,c.order_id,0::bigint from cali29_referrals.credits c
    join cali29_referrals.members m using(member_id) where m.sponsor_id=p_user_id
  ), numbered as (
    select row_number() over(order by e.at_time,e.id)+a.n as n,e.cents
    from entries e cross join account a
  )
  select case when (p_milestone-1)*10 < (select n from account) then 0
    else coalesce((select sum(cents) from numbered where n between (p_milestone-1)*10+1 and p_milestone*10),0)::bigint end;
$$;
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
  v_total:=v_legacy+v_completed+(select count(*) from cali29_referrals.credits c
    join cali29_referrals.members m using(member_id) where m.sponsor_id=p_user_id);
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
    'referral_points',v_total-v_completed-v_legacy,'total_order_count',v_total,'progress_count',case when v_milestone is not null or v_reserved then 10 else mod(v_total,10) end,
    'orders_remaining',case when v_milestone is not null or v_reserved then 0 else 10-mod(v_total,10) end,
    'reward_amount_cents',case when v_spend>=80000 then 2000 else 1000 end,
    'eligible_next_order',v_milestone is not null,'available_reward_milestone',v_milestone,'reward_reserved',v_reserved,
    'legacy_cycle_spend_cents',coalesce((select legacy_cycle_spend_cents from public.cali29_loyalty_accounts
      where shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and user_id=p_user_id),0));
end;
$$;
notify pgrst,'reload schema';
commit;
