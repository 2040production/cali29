begin;
create table public.customer_catalog_publications (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  product_id uuid not null references public.products(id) on delete cascade,
  published_at timestamptz not null default now()
);
create index on public.customer_catalog_publications(shop_id,published_at desc);
alter table public.customer_catalog_publications enable row level security;
revoke all on public.customer_catalog_publications from public,anon,authenticated;
insert into public.customer_catalog_publications(shop_id,product_id,published_at)
select shop_id,id,coalesce(created_at,now()) from public.products
where status='published';
create function public.record_customer_catalog_publication() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status='published' and (tg_op='INSERT' or old.status is distinct from new.status) then
    insert into public.customer_catalog_publications(shop_id,product_id) values(new.shop_id,new.id);
  end if;
  return new;
end $$;
revoke all on function public.record_customer_catalog_publication() from public,anon,authenticated;
create trigger record_customer_catalog_publication after insert or update of status on public.products
for each row execute function public.record_customer_catalog_publication();
create function public.customer_account_notifications()
returns table(notice_id text,title text,body text,occurred_at timestamptz,target text)
language sql stable security definer set search_path='' as $$
  select * from (
    select 'status:'||h.id::text, 'Commande '||o.order_number,
      case h.new_status when 'confirmed' then 'Commande validée'
        when 'rejected' then 'Commande refusée' when 'cancelled' then 'Commande annulée'
        when 'shipped' then 'En livraison' when 'completed' then 'Commande livrée' end,
      h.changed_at,'commandes'::text
    from public.order_status_history h join public.orders o on o.id=h.order_id
    where auth.uid() is not null and o.customer_id=auth.uid()
      and h.new_status in ('confirmed','rejected','cancelled','shipped','completed')
    union all
    select 'message:'||m.id::text,'Nouveau message','Discussion · '||o.order_number,m.created_at,'discussions'::text
    from public.order_chat_messages m join public.order_chats c on c.id=m.chat_id
      join public.orders o on o.id=c.order_id
    where auth.uid() is not null and o.customer_id=auth.uid() and m.sender_role in ('admin','driver')
      and c.deleted_at is null and (c.status='open' or c.closed_at>=now()-interval '90 days')
    union all
    select 'product:'||e.id::text,'Nouveau produit',p.name,e.published_at,'catalogue'::text
    from public.customer_catalog_publications e join public.products p on p.id=e.product_id
    where auth.uid() is not null and e.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid
      and p.status='published'
  ) n(notice_id,title,body,occurred_at,target)
  order by occurred_at desc limit 100;
$$;
revoke all on function public.customer_account_notifications() from public,anon;
grant execute on function public.customer_account_notifications() to authenticated;
notify pgrst,'reload schema';
commit;
