begin;
create table public.snake_players (
  user_id uuid primary key references auth.users(id) on delete cascade,
  lives integer not null default 5 check(lives between 0 and 5),
  next_life_at timestamptz,
  best_score integer not null default 0,
  best_level integer not null default 1,
  updated_at timestamptz not null default now()
);
create table public.snake_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  score integer
);
create index on public.snake_runs(user_id,started_at desc);
alter table public.snake_players enable row level security;
alter table public.snake_runs enable row level security;
revoke all on public.snake_players,public.snake_runs from public,anon,authenticated;
create function public.snake_state() returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p public.snake_players%rowtype; t timestamptz:=now(); n integer;
begin
  if u is null then raise exception 'authentication_required'; end if;
  insert into public.snake_players(user_id) values(u) on conflict do nothing;
  select * into p from public.snake_players where user_id=u for update;
  if p.next_life_at is not null and p.next_life_at<=t then
    n:=least(5-p.lives,1+floor(extract(epoch from (t-p.next_life_at))/1800)::integer);
    p.lives:=p.lives+n;
    p.next_life_at:=case when p.lives=5 then null else p.next_life_at+n*interval '30 minutes' end;
    update public.snake_players set lives=p.lives,next_life_at=p.next_life_at where user_id=u;
  end if;
  return jsonb_build_object('lives',p.lives,'next_life_at',p.next_life_at,'best_score',p.best_score,'best_level',p.best_level);
end $$;
create function public.snake_start() returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p public.snake_players%rowtype; run_id uuid;
begin
  perform public.snake_state();
  select * into p from public.snake_players where user_id=u for update;
  if p.lives=0 then raise exception 'no_lives'; end if;
  update public.snake_runs set finished_at=now(),score=0 where user_id=u and finished_at is null;
  update public.snake_players set lives=lives-1,next_life_at=coalesce(next_life_at,now()+interval '30 minutes') where user_id=u;
  insert into public.snake_runs(user_id) values(u) returning id into run_id;
  return jsonb_build_object('run_id',run_id,'state',public.snake_state());
end $$;
create function public.snake_finish(p_run uuid,p_food integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r public.snake_runs%rowtype; sc integer; lvl integer;
begin
  if u is null then raise exception 'authentication_required'; end if;
  select * into r from public.snake_runs where id=p_run and user_id=u for update;
  if not found or r.finished_at is not null then raise exception 'invalid_run'; end if;
  if p_food is null or p_food<0 or p_food>1000 or now()>r.started_at+interval '2 hours'
     or p_food>floor(extract(epoch from (now()-r.started_at))*5)+1
  then raise exception 'invalid_score'; end if;
  sc:=p_food*10; lvl:=1+floor(p_food/5.0)::integer;
  update public.snake_runs set finished_at=now(),score=sc where id=p_run;
  update public.snake_players set best_score=greatest(best_score,sc),
    best_level=case when sc>best_score then lvl else best_level end,updated_at=now() where user_id=u;
  return public.snake_state();
end $$;
create function public.snake_abandon(p_run uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'authentication_required'; end if;
  update public.snake_runs set finished_at=now(),score=0 where id=p_run and user_id=auth.uid() and finished_at is null;
end $$;
create function public.snake_leaderboard() returns table(pseudo text,score integer,level integer)
language sql stable security definer set search_path='' as $$
  select p.pseudo,s.best_score,s.best_level from public.snake_players s
  join public.profiles p on p.id=s.user_id
  where auth.uid() is not null and s.best_score>0 and p.pseudo is not null
  order by s.best_score desc,s.updated_at asc limit 10
$$;
revoke all on function public.snake_state(),public.snake_start(),public.snake_finish(uuid,integer),public.snake_abandon(uuid),public.snake_leaderboard() from public,anon;
grant execute on function public.snake_state(),public.snake_start(),public.snake_finish(uuid,integer),public.snake_abandon(uuid),public.snake_leaderboard() to authenticated;
notify pgrst,'reload schema';
commit;
