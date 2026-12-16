begin;
create table public.customer_order_holds (
 order_id uuid primary key references public.orders(id) on delete cascade,
 active boolean not null, reason text not null default '', updated_at timestamptz not null default now()
);
alter table public.customer_order_holds enable row level security;
create policy customer_hold_read on public.customer_order_holds for select to authenticated using (
 exists(select 1 from public.orders o where o.id=order_id and
 (o.customer_id=(select auth.uid()) or (select public.is_platform_admin()) or
 (select public.has_shop_role(o.shop_id,array['owner','admin','manager']::text[])))));
grant select on public.customer_order_holds to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('customer-hold-photos','customer-hold-photos',false,1048576,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create table public.customer_hold_photos (
 order_id uuid not null references public.customer_order_holds(order_id) on delete cascade,
 path text not null, primary key(order_id,path)
);
alter table public.customer_hold_photos enable row level security;
create policy customer_hold_photos_read on public.customer_hold_photos for select to authenticated using (
 exists(select 1 from public.customer_order_holds h where h.order_id=customer_hold_photos.order_id));
grant select on public.customer_hold_photos to authenticated;
create policy customer_hold_storage_read on storage.objects for select to authenticated using (
 bucket_id='customer-hold-photos' and exists(select 1 from public.customer_order_holds h where h.order_id::text=(storage.foldername(name))[1]));
create function public.apply_customer_order_hold(p_reference text,p_active boolean,p_reason text,p_paths text[],p_event text)
returns void language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 select id into v_id from public.orders where shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid
 and (order_number=p_reference or id::text=p_reference) limit 1 for update;
 if not found then raise exception 'order_not_found'; end if;
 if exists(select 1 from public.orders where id=v_id and status in ('completed','cancelled','rejected')) then raise exception 'order_not_active'; end if;
 insert into public.tourneo_order_status_events(event_key,order_id,status) values(p_event,v_id,case when p_active then 'on_hold' else 'hold_released' end)
 on conflict(event_key) do nothing;
 if not found then return; end if;
 insert into public.customer_order_holds(order_id,active,reason) values(v_id,p_active,coalesce(p_reason,''))
 on conflict(order_id) do update set active=excluded.active,reason=excluded.reason,updated_at=now();
 insert into public.customer_hold_photos(order_id,path)
 select v_id,name from storage.objects where bucket_id='customer-hold-photos' and (storage.foldername(name))[1]=v_id::text
 on conflict do nothing;
end $$;
revoke all on function public.apply_customer_order_hold(text,boolean,text,text[],text) from public,anon,authenticated;
grant execute on function public.apply_customer_order_hold(text,boolean,text,text[],text) to service_role;
create function public.customer_hold_notifications()
returns table(notice_id text,title text,body text,occurred_at timestamptz,target text)
language sql stable security definer set search_path='' as $$
 select 'hold:'||h.order_id||':'||h.updated_at,'Commande '||o.order_number,
 case when h.active then 'Commande mise en attente' else 'Commande reprise' end||case when h.reason<>'' then ' · '||h.reason else '' end,
 h.updated_at,'commandes'::text from public.customer_order_holds h join public.orders o on o.id=h.order_id
 where o.customer_id=(select auth.uid());
$$;
revoke all on function public.customer_hold_notifications() from public,anon;
grant execute on function public.customer_hold_notifications() to authenticated;
notify pgrst,'reload schema';
commit;
