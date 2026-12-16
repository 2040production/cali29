begin;
create or replace function public.chat_message_receipts(p_kind text,p_ids uuid[])
returns table(message_id uuid,read_at timestamptz,reader_name text)
language sql stable security definer set search_path='' as $$
 select m.id, greatest(c.admin_last_read_at,c.driver_last_read_at), 'Équipe'
 from public.order_chat_messages m join public.order_chats c on c.id=m.chat_id
 join public.orders o on o.id=c.order_id
 where p_kind='cali' and m.id=any(p_ids) and o.customer_id=(select auth.uid())
 and m.sender_role='customer' and m.sender_id=(select auth.uid())
 and c.deleted_at is null and greatest(c.admin_last_read_at,c.driver_last_read_at)>=m.created_at;
$$;
revoke all on function public.chat_message_receipts(text,uuid[]) from public,anon;
grant execute on function public.chat_message_receipts(text,uuid[]) to authenticated;
notify pgrst,'reload schema';
commit;
