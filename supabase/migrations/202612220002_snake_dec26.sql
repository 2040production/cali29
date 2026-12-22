begin;
create schema snake_dec26;
revoke all on schema snake_dec26 from public,anon,authenticated;
create table snake_dec26.event(ends timestamptz primary key,closed timestamptz);
insert into snake_dec26.event values('2027-01-01 00:00:00+01',null);
create table snake_dec26.scores(uid uuid primary key references auth.users on delete cascade,pseudo text,score integer,achieved timestamptz);
create table snake_dec26.prizes(place int primary key check(place between 1 and 3),uid uuid unique not null,amount int not null,minimum int not null,notice text,awarded timestamptz default now(),order_id uuid unique);
create function snake_dec26.capture() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if clock_timestamp() < (select ends from snake_dec26.event) then
  perform 1 from snake_dec26.event for share;
  if clock_timestamp() < (select ends from snake_dec26.event) then
   insert into snake_dec26.scores values(new.user_id,new.pseudo,new.score,clock_timestamp())
   on conflict(uid) do update set pseudo=excluded.pseudo,score=excluded.score,achieved=excluded.achieved where excluded.score>scores.score;
  end if;
 end if;
 return new;
end $$;
create trigger snake_dec26_record after insert or update on public.snake_records for each row execute function snake_dec26.capture();
insert into snake_dec26.scores select user_id,pseudo,score,updated_at from public.snake_records;
create function public.snake_dec26_board() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('server',now(),'ends',ends,'closed',closed is not null,
 'top',coalesce((select jsonb_agg(jsonb_build_object('pseudo',case when auth.uid() is not null then pseudo else left(pseudo,1)||'•••' end,'score',score) order by score desc,achieved,uid)
 from (select * from snake_dec26.scores order by score desc,achieved,uid limit 3) t),'[]'::jsonb)) from snake_dec26.event
$$;
grant execute on function public.snake_dec26_board() to authenticated,anon;
create function snake_dec26.finish() returns void language plpgsql security definer set search_path='' as $$
declare r record;
begin
 update snake_dec26.event set closed=clock_timestamp() where closed is null and ends<=clock_timestamp();
 if not found then return;end if;
 for r in
  insert into snake_dec26.prizes(place,uid,amount,minimum,notice)
  select n,uid,case n when 1 then 20 when 2 then 10 else 0 end,case n when 1 then 50 when 2 then 30 else 0 end,
   case n when 1 then '1re place ! 20 € de crédit dès 50 € d’achat sur ta prochaine commande éligible.'
    when 2 then '2e place ! 10 € de crédit dès 30 € d’achat sur ta prochaine commande éligible.'
    else '3e place ! 3 tampons ajoutés à ta carte fidélité.' end
  from (select uid,row_number() over(order by score desc,achieved,uid) n from snake_dec26.scores order by score desc,achieved,uid limit 3) t
  returning *
 loop
  perform public.enqueue_web_push(r.uid,'snake-dec26-'||r.place,'Bravo ! Neon Snake',r.notice);
 end loop;
end $$;
create function snake_dec26.run() returns void language plpgsql security definer set search_path='' as $$
begin
 perform snake_dec26.finish();
 if exists(select from snake_dec26.event where closed is not null) and exists(select from cron.job where jobname='snake-dec26-close') then
  perform cron.unschedule('snake-dec26-close');
 end if;
end $$;
select cron.schedule('snake-dec26-close','* * * * *','select snake_dec26.run()');
do $$
declare src text; patched text;
begin
 src:=pg_get_functiondef('public.customer_account_notifications()'::regprocedure);
 patched:=replace(src,'select ''status:''','select ''snake-dec26:''||place,''Bravo ! Neon Snake'',notice,awarded,''snake'' from snake_dec26.prizes where uid=auth.uid() union all select ''status:''');
 if src=patched then raise exception 'notifications';end if;execute patched;
 src:=pg_get_functiondef('public._cali29_loyalty_cycle_cents(uuid,integer)'::regprocedure);
 patched:=replace(src,'), numbered as (','union all select awarded,uid,0::bigint from snake_dec26.prizes cross join generate_series(1,3) where place=3 and uid=p_user_id ), numbered as (');
 if src=patched then raise exception 'cycle';end if;execute patched;
 src:=pg_get_functiondef('public._cali29_loyalty_snapshot(uuid)'::regprocedure);
 patched:=replace(src,'v_total:=v_legacy','v_total:=(select count(*)*3 from snake_dec26.prizes where place=3 and uid=p_user_id)+v_legacy');
 if src=patched then raise exception 'snapshot';end if;
 patched:=replace(patched,'''referral_points'',v_total-v_completed-v_legacy','''snake_stamps'',(select count(*)*3 from snake_dec26.prizes where place=3 and uid=p_user_id),''referral_points'',v_total-v_completed-v_legacy-(select count(*)*3 from snake_dec26.prizes where place=3 and uid=p_user_id)');
 execute patched;
end $$;
create function public.snake_dec26_credit(p_subtotal numeric) returns integer language sql stable security definer set search_path='' as $$
 select coalesce((select amount from snake_dec26.prizes where uid=auth.uid() and order_id is null and minimum<=p_subtotal),0)
$$;
revoke all on function public.snake_dec26_credit(numeric) from public,anon;
grant execute on function public.snake_dec26_credit(numeric) to authenticated;
create function public.snake_dec26_check(p_uid uuid,p_subtotal numeric) returns integer language sql stable security definer set search_path='' as $$
 select coalesce((select amount from snake_dec26.prizes where uid=p_uid and order_id is null and minimum<=p_subtotal),0)
$$;
revoke all on function public.snake_dec26_check(uuid,numeric) from public,anon,authenticated;
grant execute on function public.snake_dec26_check(uuid,numeric) to service_role;
create function public.snake_dec26_checkout(p_args jsonb,p_credit integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=(p_args->>'p_customer_id')::uuid; prize snake_dec26.prizes%rowtype; result jsonb;
begin
 select * into prize from snake_dec26.prizes where uid=u and amount=p_credit and amount>0 and order_id is null for update;
 if not found or (p_args->>'p_subtotal')::numeric-(p_args->>'p_discount')::numeric+p_credit<prize.minimum
 or (p_args->>'p_discount')::numeric<p_credit then raise exception 'snake_credit_unavailable';end if;
 result:=public.enregistrer_commande_cali29_v2((p_args->>'p_idempotency_key')::uuid,u,p_args->>'p_customer_name',p_args->>'p_customer_email',p_args->>'p_customer_phone',
 (p_args->>'p_delivery_method_id')::uuid,p_args->>'p_delivery_method_name',p_args->'p_delivery_address',
 (p_args->>'p_subtotal')::numeric,(p_args->>'p_delivery_fee')::numeric,(p_args->>'p_discount')::numeric,
 (p_args->>'p_total')::numeric,p_args->'p_items',null::integer);
 if not coalesce((result->>'duplicate')::boolean,false) then
  if result->>'id' is null then raise exception 'missing_order';end if;
  update snake_dec26.prizes set order_id=(result->>'id')::uuid where uid=u;
 end if;
 return result;
end $$;
revoke all on function public.snake_dec26_checkout(jsonb,integer) from public,anon,authenticated;
grant execute on function public.snake_dec26_checkout(jsonb,integer) to service_role;
create function snake_dec26.release() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('cancelled','rejected') and old.status not in ('completed','cancelled','rejected') then
  update snake_dec26.prizes set order_id=null where order_id=new.id;
 end if;
 return new;
end $$;
create trigger snake_dec26_release after update of status on public.orders for each row execute function snake_dec26.release();
revoke all on all functions in schema snake_dec26 from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
