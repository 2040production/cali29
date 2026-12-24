begin;
create table public.tourneo_edit_receipts(ticket uuid primary key,order_id uuid not null,result jsonb not null,created_at timestamptz not null default now());
alter table public.tourneo_edit_receipts enable row level security;
revoke all on public.tourneo_edit_receipts from public,anon,authenticated;
create function public.apply_received_edit(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare k uuid:=(p->>'ticket')::uuid; oid uuid:=(p->>'order')::uuid; o public.orders; patch jsonb:=p->'patch'; d jsonb; x jsonb; product public.products; units numeric; qty int; price numeric; fee numeric; reduction numeric; sub numeric:=0; lines jsonb:='[]'; totals jsonb; result jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(k::text,34));
 select r.result into result from public.tourneo_edit_receipts r where r.ticket=k;
 if found then return result;end if;
 begin
  select * into o from public.orders where id=oid and shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc' for update;
  if not found or o.status is distinct from 'pending' or coalesce(o.payment_status::text,'') not in ('unpaid','pending')
   or o.total is distinct from (p->>'previous')::numeric or (p->>'reference' is distinct from o.order_number::text and p->>'reference' is distinct from oid::text)
  then raise exception 'order_changed';end if;
  d:=o.delivery_address||jsonb_build_object('adresse',trim(patch->>'address'),'codePostal',trim(patch->>'postal'),'ville',trim(patch->>'city'),'heureSouhaitee',patch->>'time','instructions',patch->>'instructions');
  fee:=(patch->>'fee')::numeric/100;reduction:=(patch->>'discount')::numeric/100;
  if coalesce(length(d->>'adresse'),0) not between 1 and 250 or coalesce(length(d->>'ville'),0) not between 1 and 100 or coalesce(d->>'codePostal','')!~'^[0-9]{5}$'
  or coalesce(d->>'heureSouhaitee','')!~'^(([01][0-9]|2[0-3]):[0-5][0-9])?$' or length(d->>'instructions')>500
  or fee is null or reduction is null or fee not between 0 and 99999 or reduction not between 0 and 99999 or round(fee,2)<>fee or round(reduction,2)<>reduction then raise exception 'invalid_fields';end if;
  if jsonb_typeof(patch->'items') is distinct from 'array' or jsonb_array_length(patch->'items') not between 1 and 50 then raise exception 'invalid_items';end if;
  if exists(select from public.order_items where order_id=oid and stock_quantity is not null and not stock_released) then raise exception 'reserved';end if;
  delete from public.order_items where order_id=oid;
  for x in select value from jsonb_array_elements(patch->'items') loop
   select * into product from public.products where id=(x->>'id')::uuid and shop_id=o.shop_id and name=x->>'name' and status='published' and not sold_out and not track_stock for share;
   if not found then raise exception 'unavailable';end if;
   qty:=(x->>'qty')::int; units:=(x->>'size')::numeric; price:=(x->>'price')::numeric/100;
   if qty is null or qty not between 1 and 999 or units is null or units not between 0.001 and 99999 or units<>round(units,3) or price is null or price not between 0.01 and 99999 or price<>round(price,2) then raise exception 'invalid_items';end if;
   insert into public.order_items(order_id,product_id,product_name,product_description,quantity,unit_price,total_price,stock_quantity)
   values(oid,product.id,product.name,units::text||' g',qty,price,qty*price,null);
   sub:=sub+qty*price;
   lines:=lines||jsonb_build_array(jsonb_build_object('name',product.name,'unit',units::text||' g','quantity',qty,'unit_price',price,'stock_quantity',units*qty));
  end loop;
  if reduction>sub or (sub+fee-reduction)*100 is distinct from (patch->>'expected')::numeric then raise exception 'total_changed';end if;
  if (sub<o.subtotal or reduction<>o.discount) and (exists(select from public.cali29_loyalty_redemptions where order_id=oid) or exists(select from snake_dec26.prizes where order_id=oid)) then raise exception 'reward_locked';end if;
  totals:=jsonb_build_object('subtotal',sub,'discount',reduction,'delivery_fee',fee,'total',sub+fee-reduction);
  update public.orders set delivery_address=d,subtotal=sub,discount=reduction,delivery_fee=fee,total=sub+fee-reduction,updated_at=now() where id=oid;
  update public.tourneo_order_sync_outbox set payload=payload||jsonb_build_object('delivery',d,'items',lines,'totals',totals,'total',sub+fee-reduction) where order_id=oid;
  result:=jsonb_build_object('status','ok','items',lines,'delivery',d,'totals',totals);
 exception when others then
  result:=jsonb_build_object('status','rejected','code',case when SQLSTATE='P0001' then SQLERRM else SQLSTATE end);
 end;
 insert into public.tourneo_edit_receipts values(k,oid,result,now());
 return result;
end $$;
revoke all on function public.apply_received_edit(jsonb) from public,anon,authenticated;
grant execute on function public.apply_received_edit(jsonb) to service_role;
notify pgrst,'reload schema';
commit;
