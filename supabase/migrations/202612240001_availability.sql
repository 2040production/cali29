begin;
alter table public.products add column if not exists sold_out boolean not null default false;
create or replace function public.cali_check_sold_out() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (select sold_out from public.products where id=new.product_id for share) then
  raise exception 'Produit épuisé. Retirez cet article du panier.';
 end if;
 return new;
end $$;
revoke all on function public.cali_check_sold_out() from public,anon,authenticated;
drop trigger if exists cali_check_sold_out on public.order_items;
create trigger cali_check_sold_out before insert or update of product_id on public.order_items for each row execute function public.cali_check_sold_out();
do $$ begin
 update public.products set sold_out=true where id='2e2b9e7b-6920-4a4f-8163-0aeb5e83f562' and legacy_id='resine-003' and shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc';
 if not found then raise exception 'Produit non reconnu'; end if;
end $$;
notify pgrst,'reload schema';
commit;
