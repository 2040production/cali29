begin;

-- Restore API read privileges while leaving row visibility to the existing
-- shop-scoped RLS policies.
grant select on public.shop_settings to authenticated;
grant select on public.delivery_zones, public.delivery_methods to anon, authenticated;

notify pgrst, 'reload schema';
commit;
