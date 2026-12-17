
begin;
create table public.push_driver_relay (
 message_id uuid primary key, driver_id uuid not null, attempts integer not null default 0,
 next_attempt timestamptz not null default now(), leased_until timestamptz
);
alter table public.push_driver_relay enable row level security;
revoke all on public.push_driver_relay from public,anon,authenticated;
create function public.queue_driver_push_relay() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.sender_role in ('customer','admin') then
  insert into public.push_driver_relay(message_id,driver_id)
  select new.id,c.tourneo_driver_id from public.order_chats c
  where c.id=new.chat_id and c.status='open' and c.tourneo_driver_id is not null
  on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function public.queue_driver_push_relay() from public,anon,authenticated;
create trigger queue_driver_push_relay after insert on public.order_chat_messages
for each row execute function public.queue_driver_push_relay();
create function public.claim_driver_push_relay() returns table(message_id uuid,driver_id uuid)
language sql security definer set search_path='' as $$
 with picked as (select r.message_id from public.push_driver_relay r
 where r.next_attempt<=now() and (r.leased_until is null or r.leased_until<now())
 order by r.next_attempt limit 30 for update skip locked)
 update public.push_driver_relay r set leased_until=now()+interval '3 minutes',attempts=r.attempts+1
 from picked p where r.message_id=p.message_id returning r.message_id,r.driver_id;
$$;
create function public.finish_driver_push_relay(p_id uuid,p_ok boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_ok then delete from public.push_driver_relay where message_id=p_id;
 else update public.push_driver_relay set leased_until=null,next_attempt=now()+interval '2 minutes' where message_id=p_id and attempts<5;
 delete from public.push_driver_relay where message_id=p_id and attempts>=5; end if;
end $$;
revoke all on function public.claim_driver_push_relay(),public.finish_driver_push_relay(uuid,boolean) from public,anon,authenticated;
grant execute on function public.claim_driver_push_relay(),public.finish_driver_push_relay(uuid,boolean) to service_role;
commit;
