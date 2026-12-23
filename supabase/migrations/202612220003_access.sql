begin;
create table public.cali_restrictions(
 id uuid primary key default gen_random_uuid(), customer uuid references auth.users on delete cascade unique,
 address_key text unique, label text not null, created_by uuid not null, created_at timestamptz not null default now(),
 check(num_nonnulls(customer,address_key)=1));
alter table public.cali_restrictions enable row level security;
revoke all on public.cali_restrictions from public,anon,authenticated;

create function public.cali_address_key(street text,zip text) returns text
language sql immutable strict set search_path='' as $$
 select case when regexp_replace(zip,'[[:space:]]','','g') ~ '^[0-9]{5}$' and length(k)>2
 then regexp_replace(zip,'[[:space:]]','','g')||':'||k end
 from (select regexp_replace(translate(lower(street),'àâäçéèêëîïôöùûüÿ','aaaceeeeiioouuuy'),'[^a-z0-9]','','g') k) n
$$;
create function public.cali_admin_restrictions(p_action text default 'list',p_id uuid default null,p_street text default null,p_zip text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); k text; name text;
begin
 if u is null or (public.is_platform_admin() or public.has_shop_role('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid,array['owner','admin']::text[])) is not true then
  raise exception 'admin_required' using errcode='42501';
 end if;
 if p_action='account' then
  select p.pseudo into name from public.profiles p join auth.users a on a.id=p.id
  where p.id=p_id and p.id<>u and coalesce(a.raw_app_meta_data->>'platform_admin','false')<>'true'
  and not exists(select from public.shop_members where user_id=p.id);
  if name is null then raise exception 'protected_account';end if;
  insert into public.cali_restrictions(customer,label,created_by) values(p_id,name,u) on conflict(customer) do nothing;
 elsif p_action='address' then
  k:=public.cali_address_key(p_street,p_zip);
  if k is null or length(p_street)>240 then raise exception 'invalid_address';end if;
  insert into public.cali_restrictions(address_key,label,created_by) values(k,trim(p_street)||' · '||trim(p_zip),u) on conflict(address_key) do nothing;
 elsif p_action='remove' then
  delete from public.cali_restrictions where id=p_id;
 elsif p_action is distinct from 'list' then raise exception 'invalid_action';
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'account',customer is not null,'label',label) order by created_at desc) from public.cali_restrictions),'[]'::jsonb);
end $$;

create function public.cali_access_guard() returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.role()='authenticated' and exists(select from public.cali_restrictions where customer=auth.uid()) then
  raise exception 'cali_account_disabled' using errcode='42501';
 end if;
end $$;

create function public.cali_checkout_access(p_street text,p_zip text) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select from public.cali_restrictions where customer=auth.uid() or address_key=public.cali_address_key(p_street,p_zip))
$$;

create function public.cali_guard_order() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc' and exists(select from public.cali_restrictions
  where customer=new.customer_id or customer=auth.uid() or address_key=public.cali_address_key(new.delivery_address->>'adresse',new.delivery_address->>'codePostal')) then
  raise exception 'cali_order_blocked' using errcode='42501';
 end if;
 return new;
end $$;
create trigger cali_restrict_order before insert or update of customer_id,delivery_address on public.orders for each row execute function public.cali_guard_order();
revoke all on function public.cali_guard_order(), public.cali_admin_restrictions(text,uuid,text,text),public.cali_checkout_access(text,text),public.cali_access_guard() from public,anon,authenticated;
grant execute on function public.cali_admin_restrictions(text,uuid,text,text) to authenticated;
grant execute on function public.cali_checkout_access(text,text),public.cali_access_guard() to anon,authenticated,service_role;
do $$begin
 if exists(select from pg_db_role_setting s cross join lateral unnest(setconfig) v where setrole='authenticator'::regrole and v like 'pgrst.db_pre_request=%') then raise exception 'Existing API guard';end if;
end $$;
alter role authenticator set pgrst.db_pre_request='public.cali_access_guard';
notify pgrst,'reload config';
notify pgrst,'reload schema';
commit;
