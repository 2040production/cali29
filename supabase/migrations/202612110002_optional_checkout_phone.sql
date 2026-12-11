-- Les commandes peuvent être passées sans ressaisir un téléphone.
-- Le téléphone du profil reste enregistré lorsqu'il existe.
begin;

alter table public.orders
  alter column customer_phone drop not null;

create or replace function public.enregistrer_commande_cali29_v2(
  p_idempotency_key uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_method_id uuid,
  p_delivery_method_name text,
  p_delivery_address jsonb,
  p_subtotal numeric,
  p_delivery_fee numeric,
  p_discount numeric,
  p_total numeric,
  p_items jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_reference text;
  v_item jsonb;
  v_product_id uuid;
  v_tracks_stock boolean;
  v_stock_quantity numeric(12,3);
  v_stock_available numeric(12,3);
begin
  if p_idempotency_key is null then raise exception 'idempotency_key_required' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_customer_name,'')), '') is null then raise exception 'customer_name_required' using errcode = '22023'; end if;
  if jsonb_typeof(p_delivery_address) <> 'object' or
     nullif(btrim(p_delivery_address->>'adresse'),'') is null or
     nullif(btrim(p_delivery_address->>'codePostal'),'') is null or
     nullif(btrim(p_delivery_address->>'ville'),'') is null or
     nullif(btrim(p_delivery_address->>'heureSouhaitee'),'') is null then
    raise exception 'delivery_address_required' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  if p_subtotal < 0 or p_delivery_fee < 0 or p_discount < 0 or p_total < 0 then
    raise exception 'invalid_totals' using errcode = '22023';
  end if;

  select * into v_order from public.orders where idempotency_key = p_idempotency_key for update;
  if found then return jsonb_build_object('id', v_order.id, 'order_id', v_order.id,
    'order_number', v_order.order_number, 'duplicate', true); end if;

  loop
    v_reference := 'CALI-' || lpad(nextval('public.cali29_order_number_seq')::text, 5, '0');
    exit when not exists (select 1 from public.orders where order_number = v_reference);
  end loop;

  insert into public.orders(shop_id, customer_id, order_number, status, payment_status,
    customer_name, customer_email, customer_phone, delivery_method_id, delivery_method_name, delivery_address,
    subtotal, delivery_fee, discount, total, idempotency_key)
  values ('5a2d6373-8f06-4fb9-ac90-a87d237a8cbc', p_customer_id, v_reference,
    'pending', 'pending', left(btrim(p_customer_name),160), nullif(btrim(p_customer_email),''),
    nullif(left(btrim(coalesce(p_customer_phone,'')),40),''), p_delivery_method_id,
    nullif(btrim(p_delivery_method_name),''), p_delivery_address,
    round(p_subtotal,2), round(p_delivery_fee,2), round(p_discount,2), round(p_total,2), p_idempotency_key)
  returning * into v_order;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if nullif(v_item->>'product_id','') is null or
       nullif(btrim(coalesce(v_item->>'product_name','')),'') is null or
       coalesce((v_item->>'quantity')::integer,0) not between 1 and 100 or
       coalesce((v_item->>'unit_price')::numeric,-1) < 0 or
       coalesce((v_item->>'total_price')::numeric,-1) < 0 then
      raise exception 'invalid_item' using errcode = '22023';
    end if;
    v_product_id := (v_item->>'product_id')::uuid;
    select p.track_stock into v_tracks_stock from public.products p
      where p.id=v_product_id and p.shop_id=v_order.shop_id and p.status='published'
      for update;
    if not found then raise exception 'product_unavailable' using errcode='22023'; end if;
    v_stock_quantity := null;
    if coalesce(v_tracks_stock,false) then
      v_stock_quantity := nullif(v_item->>'stock_quantity','')::numeric;
      if v_stock_quantity is null or v_stock_quantity <= 0 then
        raise exception 'invalid_stock_quantity' using errcode='22023';
      end if;
      select i.quantity into v_stock_available from public.inventory i
        where i.shop_id=v_order.shop_id and i.product_id=v_product_id for update;
      if not found or v_stock_quantity > v_stock_available then
        raise exception 'insufficient_stock' using errcode='22023';
      end if;
      update public.inventory set quantity=quantity-v_stock_quantity, updated_at=now()
        where shop_id=v_order.shop_id and product_id=v_product_id;
    end if;
    insert into public.order_items(order_id, product_id, product_name, product_description,
      quantity, unit_price, total_price, stock_quantity)
    values (v_order.id, v_product_id,
      left(v_item->>'product_name',200), left(coalesce(v_item->>'product_description',''),300),
      (v_item->>'quantity')::integer, round((v_item->>'unit_price')::numeric,2),
      round((v_item->>'total_price')::numeric,2), v_stock_quantity);
  end loop;

  return jsonb_build_object('id', v_order.id, 'order_id', v_order.id,
    'order_number', v_order.order_number, 'duplicate', false);
exception when unique_violation then
  select * into v_order from public.orders where idempotency_key = p_idempotency_key;
  if found then return jsonb_build_object('id', v_order.id, 'order_id', v_order.id,
    'order_number', v_order.order_number, 'duplicate', true); end if;
  raise;
end;
$$;

revoke all on function public.enregistrer_commande_cali29_v2(uuid,uuid,text,text,text,uuid,text,jsonb,numeric,numeric,numeric,numeric,jsonb) from public, anon, authenticated;
grant execute on function public.enregistrer_commande_cali29_v2(uuid,uuid,text,text,text,uuid,text,jsonb,numeric,numeric,numeric,numeric,jsonb) to service_role;

commit;
