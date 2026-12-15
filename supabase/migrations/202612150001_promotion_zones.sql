-- Limite les promotions existantes aux communes de Brest métropole.
alter table public.product_prices add column if not exists promo_cities text[] not null default '{}';
update public.product_prices pp
set promo_cities = array['Brest','Bohars','Gouesnou','Guilers','Guipavas','Le Relecq-Kerhuon','Plougastel-Daoulas','Plouzané']
from public.products p
where pp.product_id=p.id and p.legacy_id in ('resine-002','resine-003')
  and pp.city is null and pp.quantity_min=10 and pp.quantity_max=10 and pp.promo_price is not null;
