begin;

-- TOURNEO may send either CALI29's displayed order number or the source UUID.
-- Resolve both while keeping the CALI29 shop boundary explicit.
create or replace function public.apply_tourneo_order_status(
  p_reference text,
  p_status text,
  p_event_key text,
  p_tourneo_order_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_chat public.order_chats%rowtype;
  v_chat_id uuid;
  v_new_event boolean;
  v_notify_assignment boolean := false;
begin
  if nullif(btrim(p_reference), '') is null or nullif(btrim(p_event_key), '') is null then
    raise exception 'sync_identity_required' using errcode = '22023';
  end if;
  if p_status not in ('confirmed', 'preparing', 'shipped', 'not_delivered', 'completed', 'rejected', 'cancelled') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;

  select * into v_order
  from public.orders o
  where o.shop_id = '5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'::uuid
    and (o.order_number = p_reference or o.id::text = p_reference)
  order by (o.order_number = p_reference) desc
  limit 1
  for update;
  if not found then
    raise exception 'cali29_order_not_found' using errcode = 'P0002';
  end if;

  insert into public.tourneo_order_status_events(event_key, order_id, status)
  values (p_event_key, v_order.id, p_status)
  on conflict (event_key) do nothing;
  v_new_event := found;
  if not v_new_event then
    return jsonb_build_object('order_id', v_order.id, 'status', v_order.status, 'duplicate', true);
  end if;

  -- A delivery can be completed in TOURNEO before the intermediate
  -- shipped event reaches CALI29. Record that transition first.
  if v_order.status = 'preparing' and p_status = 'completed' then
    update public.orders set status = 'shipped', updated_at = now() where id = v_order.id;
    v_order.status := 'shipped';
  end if;

  if v_order.status is distinct from p_status then
    update public.orders set status = p_status, updated_at = now() where id = v_order.id;
  end if;

  if p_status = 'preparing' and v_order.customer_id is not null then
    select * into v_chat from public.order_chats where order_id = v_order.id for update;
    if found then
      if v_chat.deleted_at is not null then
        return jsonb_build_object('order_id', v_order.id, 'status', p_status, 'duplicate', false, 'chat_opened', false, 'chat_deleted', true);
      end if;
      if v_chat.status = 'closed' and v_chat.close_reason = 'admin' then
        return jsonb_build_object('order_id', v_order.id, 'status', p_status, 'duplicate', false, 'chat_opened', false, 'chat_closed_by_admin', true);
      end if;
      v_chat_id := v_chat.id;
      v_notify_assignment := (v_chat.status <> 'open') or (v_order.status is distinct from p_status);
      update public.order_chats
      set tourneo_order_id = p_tourneo_order_id,
          tourneo_order_reference = p_reference,
          status = 'open', opened_at = coalesce(opened_at, now()),
          closed_by = null, closed_at = null, close_reason = null, updated_at = now()
      where id = v_chat_id;
    else
      insert into public.order_chats(order_id, tourneo_order_id, tourneo_order_reference, status, opened_by, opened_at)
      values (v_order.id, p_tourneo_order_id, p_reference, 'open', null, now())
      on conflict (order_id) do nothing returning id into v_chat_id;
      v_notify_assignment := v_chat_id is not null;
      if v_chat_id is null then
        return jsonb_build_object('order_id', v_order.id, 'status', p_status, 'duplicate', false, 'chat_opened', false);
      end if;
    end if;
    if v_notify_assignment then
      insert into public.order_chat_messages(chat_id, sender_role, sender_id, sender_name, body)
      values (v_chat_id, 'system', v_order.customer_id, 'CALI29', 'Ta commande est attribuée à un livreur. Tu peux maintenant échanger avec notre équipe ici.');
    end if;
  end if;

  return jsonb_build_object('order_id', v_order.id, 'status', p_status, 'duplicate', false, 'chat_opened', v_chat_id is not null);
end;
$$;

revoke all on function public.apply_tourneo_order_status(text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.apply_tourneo_order_status(text, text, text, uuid) to service_role;

notify pgrst, 'reload schema';
commit;

