begin;
create table public.cali_guest_sessions(
 order_id uuid primary key references public.orders(id) on delete cascade,
 digest bytea not null unique, created_at timestamptz not null default now());
alter table public.cali_guest_sessions enable row level security;
revoke all on public.cali_guest_sessions from public,anon,authenticated;

create function public.cali_guest_create(p_token text,p_args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ticket bytea:=sha256(convert_to(p_token,'UTF8')); key_id uuid:=(p_args->>'p_idempotency_key')::uuid; result jsonb; oid uuid;
begin
 if p_token is null or p_token !~ '^[a-f0-9-]{72}$' or key_id is null then raise exception 'guest_required';end if;
 perform pg_advisory_xact_lock(hashtextextended(key_id::text,0));
 if exists(select from public.orders where idempotency_key=key_id) then
  select o.id into oid from public.orders o join public.cali_guest_sessions g on g.order_id=o.id
   where o.idempotency_key=key_id and o.customer_id is null and g.digest=ticket;
  if not found then raise exception 'guest_unavailable';end if;
  return (select jsonb_build_object('id',id,'order_number',order_number,'duplicate',true) from public.orders where id=oid);
 end if;
 result:=public.enregistrer_commande_cali29_v2(key_id,null::uuid,'Invité',null::text,null::text,
 (p_args->>'p_delivery_method_id')::uuid,p_args->>'p_delivery_method_name',p_args->'p_delivery_address',
 (p_args->>'p_subtotal')::numeric,(p_args->>'p_delivery_fee')::numeric,(p_args->>'p_discount')::numeric,
 (p_args->>'p_total')::numeric,p_args->'p_items',null::integer);
 if coalesce((result->>'duplicate')::boolean,false) then raise exception 'guest_unavailable';end if;
 oid:=coalesce(result->>'id',result->>'order_id')::uuid;
 insert into public.cali_guest_sessions(order_id,digest) values(oid,ticket);
 insert into public.order_chats(order_id,opened_by,status) values(oid,oid,'open');
 return result;
end $$;
revoke all on function public.cali_guest_create(text,jsonb) from public,anon,authenticated;
grant execute on function public.cali_guest_create(text,jsonb) to service_role;

create function public.cali_guest_expire() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('completed','cancelled','rejected') and exists(select from public.cali_guest_sessions where order_id=new.id) then
  delete from public.cali_guest_sessions where order_id=new.id;
  update public.order_chats set status='closed',closed_at=now(),close_reason=case when new.status='completed' then 'delivered' else 'cancelled' end where order_id=new.id and status='open';
 end if;
 return new;
end $$;
create trigger cali_guest_expire after update of status on public.orders for each row execute function public.cali_guest_expire();

do $patch$
declare f regprocedure; def text; patched text;
begin
 f:='public.guard_customer_order_chat_message()'::regprocedure;
 def:=pg_get_functiondef(f);
 patched:=replace(def,'o.customer_id=new.sender_id','(o.customer_id=new.sender_id or (o.customer_id is null and new.sender_id=o.id and exists(select from public.cali_guest_sessions g where g.order_id=o.id)))');
 if def=patched then raise exception 'guard_changed';end if;execute patched;
 f:='public.apply_tourneo_order_status(text,text,text,uuid)'::regprocedure;
 def:=pg_get_functiondef(f);
 patched:=replace(def,'v_order.customer_id is not null then','(v_order.customer_id is not null or exists(select from public.cali_guest_sessions where order_id=v_order.id)) then');
 if def=patched then raise exception 'sync_changed';end if;
 def:=replace(patched,'''system'', v_order.customer_id,','''system'', coalesce(v_order.customer_id,v_order.id),');
 if def=patched then raise exception 'system_changed';end if;execute def;
end $patch$;

create function public.cali29_guest_chat(p_token text,p_body text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype;c public.order_chats%rowtype;sent boolean:=false;
begin
 if p_token is null or length(p_token)<>72 then return '{"active":false}'::jsonb;end if;
 select x.* into o from public.cali_guest_sessions g join public.orders x on x.id=g.order_id
 where g.digest=sha256(convert_to(p_token,'UTF8')) and x.customer_id is null and x.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'
 and x.status in ('pending','confirmed','preparing','shipped','not_delivered') for share of x;
 if not found then return '{"active":false}'::jsonb;end if;
 select * into c from public.order_chats where order_id=o.id and deleted_at is null and status='open' for update;
 if not found then return jsonb_build_object('active',true,'reference',o.order_number,'status',o.status,'open',false);end if;
 if p_body is not null then
  if length(trim(p_body)) not between 1 and 1000 or (select count(*) from public.order_chat_messages where chat_id=c.id and sender_role='customer' and created_at>now()-interval '1 minute')>=15 then raise exception 'message_unavailable';end if;
  insert into public.order_chat_messages(chat_id,sender_id,sender_role,sender_name,body) values(c.id,o.id,'customer','Invité',trim(p_body));
  sent:=true;
 end if;
 return jsonb_build_object('active',true,'reference',o.order_number,'status',o.status,'open',true,'sent',sent,
 'messages',(select coalesce(jsonb_agg(m order by m.created_at,m.id),'[]'::jsonb) from (
 select id,sender_role as role,body,created_at from public.order_chat_messages where chat_id=c.id order by created_at desc,id desc limit 60) m));
end $$;
revoke all on function public.cali29_guest_chat(text,text) from public;
grant execute on function public.cali29_guest_chat(text,text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
