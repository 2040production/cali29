begin;

alter table public.order_chat_messages
  add column if not exists attachment_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'order-chat-attachments',
  'order-chat-attachments',
  false,
  1048576,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = 1048576,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']::text[];

drop policy if exists order_chat_attachments_customer_upload on storage.objects;
create policy order_chat_attachments_customer_upload
on storage.objects for insert to authenticated
with check (
  bucket_id = 'order-chat-attachments'
  and exists (
    select 1
    from public.order_chats c
    join public.orders o on o.id = c.order_id
    where c.id::text = (storage.foldername(name))[1]
      and c.status = 'open'
      and c.deleted_at is null
      and o.customer_id = (select auth.uid())
  )
);

drop policy if exists order_chat_attachments_admin_upload on storage.objects;
create policy order_chat_attachments_admin_upload
on storage.objects for insert to authenticated
with check (
  bucket_id = 'order-chat-attachments'
  and exists (
    select 1
    from public.order_chats c
    join public.orders o on o.id = c.order_id
    where c.id::text = (storage.foldername(name))[1]
      and c.status = 'open'
      and c.deleted_at is null
      and (
        (select public.is_platform_admin())
        or (select public.has_shop_role(o.shop_id, array['owner','admin','manager']::text[]))
      )
  )
);

drop policy if exists order_chat_attachments_participant_read on storage.objects;
create policy order_chat_attachments_participant_read
on storage.objects for select to authenticated
using (
  bucket_id = 'order-chat-attachments'
  and exists (
    select 1
    from public.order_chats c
    join public.orders o on o.id = c.order_id
    where c.id::text = (storage.foldername(name))[1]
      and c.deleted_at is null
      and (c.status = 'open' or c.closed_at >= now() - interval '90 days')
      and (
        o.customer_id = (select auth.uid())
        or (select public.is_platform_admin())
        or (select public.has_shop_role(o.shop_id, array['owner','admin','manager']::text[]))
      )
  )
);

drop policy if exists order_chat_attachments_participant_delete on storage.objects;
create policy order_chat_attachments_participant_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'order-chat-attachments'
  and exists (
    select 1
    from public.order_chats c
    join public.orders o on o.id = c.order_id
    where c.id::text = (storage.foldername(name))[1]
      and c.status = 'open'
      and c.deleted_at is null
      and (
        o.customer_id = (select auth.uid())
        or (select public.is_platform_admin())
        or (select public.has_shop_role(o.shop_id, array['owner','admin','manager']::text[]))
      )
  )
);

drop policy if exists order_chats_customer_read on public.order_chats;
create policy order_chats_customer_read on public.order_chats
for select to authenticated using (
  deleted_at is null
  and (status = 'open' or closed_at >= now() - interval '90 days')
  and exists (
    select 1 from public.orders o
    where o.id = order_id and o.customer_id = (select auth.uid())
  )
);

drop policy if exists order_chat_messages_customer_read on public.order_chat_messages;
create policy order_chat_messages_customer_read on public.order_chat_messages
for select to authenticated using (
  exists (
    select 1 from public.order_chats c
    join public.orders o on o.id = c.order_id
    where c.id = chat_id and c.deleted_at is null
      and (c.status = 'open' or c.closed_at >= now() - interval '90 days')
      and o.customer_id = (select auth.uid())
  )
);

drop policy if exists order_chats_admin_read on public.order_chats;
create policy order_chats_admin_read on public.order_chats
for select to authenticated using (
  deleted_at is null
  and (status = 'open' or closed_at >= now() - interval '90 days')
  and (
    (select public.is_platform_admin())
    or exists (
      select 1 from public.orders o where o.id = order_id
        and (select public.has_shop_role(o.shop_id, array['owner','admin','manager']::text[]))
    )
  )
);

drop policy if exists order_chat_messages_admin_read on public.order_chat_messages;
create policy order_chat_messages_admin_read on public.order_chat_messages
for select to authenticated using (
  exists (
    select 1 from public.order_chats c
    join public.orders o on o.id = c.order_id
    where c.id = chat_id and c.deleted_at is null
      and (c.status = 'open' or c.closed_at >= now() - interval '90 days')
      and (
        (select public.is_platform_admin())
        or (select public.has_shop_role(o.shop_id, array['owner','admin','manager']::text[]))
      )
  )
);

create or replace function public.send_order_chat_attachment(
  p_chat_id uuid,
  p_storage_path text,
  p_caption text default ''
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_message_id uuid;
  v_caption text := left(btrim(coalesce(p_caption, '')), 500);
begin
  if v_user_id is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if p_storage_path is null or p_storage_path !~ ('^' || p_chat_id::text || '/[A-Za-z0-9._-]+\.(webp|jpg|png)$') then
    raise exception 'invalid_attachment_path' using errcode = '22023';
  end if;
  select o.* into v_order
  from public.order_chats c join public.orders o on o.id = c.order_id
  where c.id = p_chat_id and c.status = 'open' and c.deleted_at is null
    and o.status in ('confirmed','preparing','shipped','not_delivered')
    and o.customer_id = v_user_id;
  if not found then raise exception 'chat_not_available' using errcode = '42501'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'order-chat-attachments' and name = p_storage_path) then
    raise exception 'attachment_not_found' using errcode = '22023';
  end if;

  insert into public.order_chat_messages(chat_id, sender_role, sender_id, sender_name, body, attachment_path)
  values (p_chat_id, 'customer', v_user_id, left(coalesce(v_order.customer_name, 'Client'), 100),
    coalesce(nullif(v_caption, ''), 'Photo'), p_storage_path)
  returning id into v_message_id;

  insert into public.admin_notifications(shop_id, event_type, order_id, chat_id, title, body, dedupe_key)
  values (v_order.shop_id, 'new_message', v_order.id, p_chat_id, 'Nouvelle photo · ' || v_order.order_number,
    coalesce(nullif(v_caption, ''), 'Photo envoyée'), 'message:' || v_message_id::text)
  on conflict (dedupe_key) do nothing;
  return v_message_id;
end;
$$;
revoke all on function public.send_order_chat_attachment(uuid, text, text) from public, anon;
grant execute on function public.send_order_chat_attachment(uuid, text, text) to authenticated;

create or replace function public.admin_send_order_chat_attachment(
  p_chat_id uuid,
  p_storage_path text,
  p_caption text default ''
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_message_id uuid;
  v_caption text := left(btrim(coalesce(p_caption, '')), 500);
begin
  if v_user is null or not exists (
    select 1 from public.order_chats c join public.orders o on o.id = c.order_id
    where c.id = p_chat_id and c.status = 'open' and c.deleted_at is null
      and o.status in ('confirmed','preparing','shipped','not_delivered')
      and ((select public.is_platform_admin()) or
        (select public.has_shop_role(o.shop_id, array['owner','admin','manager']::text[])))
  ) then raise exception 'chat_not_available' using errcode = '42501'; end if;
  if p_storage_path is null or p_storage_path !~ ('^' || p_chat_id::text || '/[A-Za-z0-9._-]+\.(webp|jpg|png)$') then
    raise exception 'invalid_attachment_path' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'order-chat-attachments' and name = p_storage_path) then
    raise exception 'attachment_not_found' using errcode = '22023';
  end if;
  insert into public.order_chat_messages(chat_id, sender_role, sender_id, sender_name, body, attachment_path)
  values (p_chat_id, 'admin', v_user,
    left(coalesce((select first_name || ' ' || last_name from public.profiles where id = v_user), 'Équipe CALI29'), 100),
    coalesce(nullif(v_caption, ''), 'Photo'), p_storage_path)
  returning id into v_message_id;
  return v_message_id;
end;
$$;
revoke all on function public.admin_send_order_chat_attachment(uuid, text, text) from public, anon;
grant execute on function public.admin_send_order_chat_attachment(uuid, text, text) to authenticated;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.unschedule(jobid) from cron.job where jobname = 'cali29-chat-retention-daily';
select cron.schedule(
  'cali29-chat-retention-daily',
  '20 3 * * *',
  $$
    select net.http_post(
      url := 'https://vexntpftkynijqssqwro.supabase.co/functions/v1/cali29-chat-bridge',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', 'sb_publishable_H3A8FpzVAIjYUuOMoAKVuw_SKNwedEz'
      ),
      body := '{"action":"cleanup_expired"}'::jsonb
    );
  $$
);

notify pgrst, 'reload schema';
commit;
