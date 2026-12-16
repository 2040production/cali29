begin;
create table public.order_message_first_reads (
 message_id uuid not null references public.order_chat_messages(id) on delete cascade,
 reader_role text not null check(reader_role in ('customer','admin','driver')),
 read_at timestamptz not null,
 primary key(message_id,reader_role)
);
alter table public.order_message_first_reads enable row level security;
revoke all on public.order_message_first_reads from public,anon,authenticated;
create function public.capture_order_first_read() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.order_message_first_reads(message_id,reader_role,read_at)
 select m.id,r.role,r.at from public.order_chat_messages m
 cross join lateral (values ('customer',new.customer_last_read_at),('admin',new.admin_last_read_at),('driver',new.driver_last_read_at)) r(role,at)
 where m.chat_id=new.id and m.sender_role<>r.role and r.at is not null and m.created_at<=r.at
 on conflict do nothing;
 return new;
end $$;
create trigger capture_order_first_read after update of customer_last_read_at,admin_last_read_at,driver_last_read_at on public.order_chats
 for each row execute function public.capture_order_first_read();
create or replace function public.chat_message_receipts(p_kind text,p_ids uuid[])
returns table(message_id uuid,read_at timestamptz,reader_name text)
language sql stable security definer set search_path='' as $$
 select m.id,r.read_at,'Équipe'::text from public.order_chat_messages m
 join public.order_chats c on c.id=m.chat_id join public.orders o on o.id=c.order_id
 join public.order_message_first_reads r on r.message_id=m.id
 where p_kind='cali' and m.id=any(p_ids) and o.customer_id=(select auth.uid())
 and m.sender_role='customer' and m.sender_id=(select auth.uid()) and c.deleted_at is null
 union all
 select m.id,r.read_at,'Client'::text from public.order_chat_messages m
 join public.order_chats c on c.id=m.chat_id join public.orders o on o.id=c.order_id
 join public.order_message_first_reads r on r.message_id=m.id and r.reader_role='customer'
 where p_kind='cali' and m.id=any(p_ids) and m.sender_role='admin'
 and c.deleted_at is null and ((select public.is_platform_admin()) or
 (select public.has_shop_role(o.shop_id,array['owner','admin','manager']::text[])))
 order by 2 asc;
$$;
revoke all on function public.capture_order_first_read(),public.chat_message_receipts(text,uuid[]) from public,anon;
grant execute on function public.chat_message_receipts(text,uuid[]) to authenticated;
notify pgrst,'reload schema';
commit;
