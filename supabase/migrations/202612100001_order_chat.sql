create table if not exists public.order_chats (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  tourneo_order_id uuid not null unique,
  tourneo_order_reference text not null unique,
  status text not null default 'open' check (status in ('open', 'closed')),
  opened_by uuid not null,
  opened_at timestamptz not null default now(),
  closed_by uuid,
  closed_at timestamptz,
  close_reason text check (close_reason in ('delivered', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.order_chats(id) on delete cascade,
  sender_role text not null check (sender_role in ('customer', 'driver', 'admin')),
  sender_id uuid not null,
  sender_name text not null default '',
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists order_chat_messages_chat_date_idx
  on public.order_chat_messages(chat_id, created_at);

alter table public.order_chats enable row level security;
alter table public.order_chat_messages enable row level security;

revoke all on public.order_chats, public.order_chat_messages from anon, authenticated;
grant select on public.order_chats, public.order_chat_messages to authenticated;

drop policy if exists order_chats_customer_read on public.order_chats;
create policy order_chats_customer_read on public.order_chats
for select to authenticated
using (exists (
  select 1 from public.orders o
  where o.id = order_chats.order_id and o.customer_id = (select auth.uid())
));

drop policy if exists order_chat_messages_customer_read on public.order_chat_messages;
create policy order_chat_messages_customer_read on public.order_chat_messages
for select to authenticated
using (exists (
  select 1
  from public.order_chats c
  join public.orders o on o.id = c.order_id
  where c.id = order_chat_messages.chat_id
    and o.customer_id = (select auth.uid())
));

create or replace function public.send_order_chat_message(p_chat_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_message_id uuid;
begin
  if v_user_id is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if nullif(btrim(coalesce(p_body, '')), '') is null or char_length(btrim(p_body)) > 2000 then
    raise exception 'invalid_message' using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.order_chats c
    join public.orders o on o.id = c.order_id
    where c.id = p_chat_id and c.status = 'open' and o.customer_id = v_user_id
  ) then raise exception 'chat_not_available' using errcode = '42501'; end if;

  insert into public.order_chat_messages(chat_id, sender_role, sender_id, sender_name, body)
  values (p_chat_id, 'customer', v_user_id, 'Client', btrim(p_body))
  returning id into v_message_id;
  return v_message_id;
end;
$$;

revoke all on function public.send_order_chat_message(uuid, text) from public, anon;
grant execute on function public.send_order_chat_message(uuid, text) to authenticated;

create or replace function public.close_order_chat_on_cancel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status is distinct from new.status then
    update public.order_chats
    set status = 'closed', close_reason = 'cancelled', closed_at = coalesce(closed_at, now()), updated_at = now()
    where order_id = new.id and status = 'open';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_close_chat_on_cancel on public.orders;
create trigger orders_close_chat_on_cancel
after update of status on public.orders
for each row execute function public.close_order_chat_on_cancel();

do $$ begin
  alter publication supabase_realtime add table public.order_chats;
exception when duplicate_object then null;
end $$;

do $$ begin
  alter publication supabase_realtime add table public.order_chat_messages;
exception when duplicate_object then null;
end $$;
