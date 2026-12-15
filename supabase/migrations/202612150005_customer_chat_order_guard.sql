begin;
-- Customer messages must belong to a live, assigned TOURNEO order.
create or replace function public.guard_customer_order_chat_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.sender_role = 'customer' and not exists (
    select 1 from public.order_chats c join public.orders o on o.id=c.order_id
    where c.id=new.chat_id and c.status='open' and c.deleted_at is null
      and c.tourneo_order_id is not null
      and o.status in ('preparing','shipped','not_delivered')
      and o.customer_id=new.sender_id
  ) then
    raise exception 'chat_not_available' using errcode='42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_customer_order_chat_message() from public,anon,authenticated;
drop trigger if exists guard_customer_order_chat_message on public.order_chat_messages;
create trigger guard_customer_order_chat_message before insert on public.order_chat_messages
for each row execute function public.guard_customer_order_chat_message();
notify pgrst,'reload schema';
commit;
