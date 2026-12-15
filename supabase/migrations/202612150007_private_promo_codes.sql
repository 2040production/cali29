begin;
alter table public.cali29_discount_codes add column if not exists restricted_to_accounts boolean not null default false;
create table public.cali29_discount_accounts (
  code_id uuid not null references public.cali29_discount_codes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key(code_id,user_id)
);
alter table public.cali29_discount_accounts enable row level security;
revoke all on public.cali29_discount_accounts from anon,authenticated;
grant select,insert,delete on public.cali29_discount_accounts to authenticated;
grant select on public.cali29_discount_accounts to service_role;
create policy discount_accounts_admin on public.cali29_discount_accounts for all to authenticated
using (exists(select 1 from public.cali29_discount_codes c where c.id=code_id and
  (public.is_platform_admin() or public.has_shop_role(c.shop_id,array['owner','admin','manager']::text[]))))
with check (exists(select 1 from public.cali29_discount_codes c where c.id=code_id and
  (public.is_platform_admin() or public.has_shop_role(c.shop_id,array['owner','admin','manager']::text[]))));
drop policy cali29_discounts_public_read on public.cali29_discount_codes;
create policy cali29_discounts_public_read on public.cali29_discount_codes for select to anon,authenticated
using (shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid and is_active and not restricted_to_accounts);
insert into public.cali29_discount_codes(shop_id,code,discount_type,discount_value,restricted_to_accounts)
values ('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc','CALI10','fixed',10,true)
on conflict(shop_id,code) do nothing;
create function public.available_customer_discount_codes()
returns table(code text,discount_type text,discount_value numeric,minimum_subtotal numeric,starts_at timestamptz,ends_at timestamptz,is_active boolean)
language sql stable security definer set search_path='' as $$
 select c.code,c.discount_type,c.discount_value,c.minimum_subtotal,c.starts_at,c.ends_at,c.is_active
 from public.cali29_discount_codes c where c.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid
 and c.is_active and (not c.restricted_to_accounts or exists (
   select 1 from public.cali29_discount_accounts a where a.code_id=c.id and a.user_id=auth.uid()));
$$;
create function public.admin_search_discount_accounts(p_search text)
returns table(id uuid,pseudo text)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not (public.is_platform_admin() or public.has_shop_role('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid,array['owner','admin','manager']::text[])) then
   raise exception 'admin_required' using errcode='42501'; end if;
 return query select p.id,p.pseudo::text from public.profiles p
 where p.pseudo is not null and length(trim(p_search))>=2 and position(lower(trim(p_search)) in lower(p.pseudo))>0
 order by p.pseudo limit 20;
end $$;
create function public.admin_discount_accounts(p_code_id uuid)
returns table(id uuid,pseudo text) language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.cali29_discount_codes c where c.id=p_code_id and
    (public.is_platform_admin() or public.has_shop_role(c.shop_id,array['owner','admin','manager']::text[]))) then
   raise exception 'admin_required' using errcode='42501'; end if;
 return query select a.user_id,coalesce(p.pseudo::text,a.user_id::text)
 from public.cali29_discount_accounts a left join public.profiles p on p.id=a.user_id
 where a.code_id=p_code_id order by 2;
end $$;
revoke all on function public.admin_discount_accounts(uuid) from public,anon;
grant execute on function public.admin_discount_accounts(uuid) to authenticated;
revoke all on function public.available_customer_discount_codes(),public.admin_search_discount_accounts(text) from public,anon;
grant execute on function public.available_customer_discount_codes(),public.admin_search_discount_accounts(text) to authenticated;
notify pgrst,'reload schema';
commit;
