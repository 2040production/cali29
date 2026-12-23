begin;
create or replace function public.cali_delivery_minimums() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('settings',jsonb_build_object('minimum_order_by_city',settings->'minimum_order_by_city')) from public.shop_settings where shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'
$$;
revoke all on function public.cali_delivery_minimums() from public;
grant execute on function public.cali_delivery_minimums() to anon,authenticated;
notify pgrst,'reload schema';
commit;
