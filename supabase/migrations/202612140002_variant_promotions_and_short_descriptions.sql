-- Promotions are stored per product variation. The regular price remains intact.
alter table public.product_prices
  add column if not exists promo_price numeric(12,2);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.product_prices'::regclass
      and conname = 'product_prices_promo_price_check'
  ) then
    alter table public.product_prices
      add constraint product_prices_promo_price_check
      check (promo_price is null or (promo_price >= 0 and promo_price < total_price));
  end if;
end;
$$;

do $$
declare
  v_rows integer;
begin
  update public.product_prices pp
  set promo_price = 70
  from public.products p
  where pp.product_id = p.id
    and p.legacy_id = 'resine-003'
    and pp.city is null
    and pp.quantity_min = 10
    and pp.quantity_max = 10;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'Expected one standard 10 g Lemon Mint variation, updated %', v_rows;
  end if;

  update public.product_prices pp
  set promo_price = 60
  from public.products p
  where pp.product_id = p.id
    and p.legacy_id = 'resine-002'
    and pp.city is null
    and pp.quantity_min = 10
    and pp.quantity_max = 10;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'Expected one standard 10 g Ice Cream variation, updated %', v_rows;
  end if;
end;
$$;

update public.products
set description = case legacy_id
  when 'fleur-001' then 'Profil aromatique boisé et terreux, relevé de notes citronnées.'
  when 'resine-002' then 'Résine aux notes douces et crémeuses, proposée en plusieurs formats.'
  when 'resine-003' then 'Résine aux notes fraîches et citronnées, proposée en plusieurs formats.'
  when 'resine-001' then 'Résine aux notes fruitées et fraîches, proposée en plusieurs formats.'
  when 'accessoire-001' then 'Format compact proposé en plusieurs options.'
  else description
end
where legacy_id in ('fleur-001', 'resine-002', 'resine-003', 'resine-001', 'accessoire-001');
