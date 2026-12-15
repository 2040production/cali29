begin;
create table public.snake_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references auth.users(id) on delete cascade,
  pseudo text not null,
  score integer not null check(score>0),
  level integer not null check(level>0),
  updated_at timestamptz not null default now()
);
alter table public.snake_records enable row level security;
revoke all on public.snake_records from public,anon,authenticated;
grant select on public.snake_records to authenticated;
create policy snake_records_read on public.snake_records for select to authenticated using (true);
create function public.snake_publish_record() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.best_score>0 and (tg_op='INSERT' or new.best_score>old.best_score) then
    insert into public.snake_records(user_id,pseudo,score,level,updated_at)
      select new.user_id,p.pseudo,new.best_score,new.best_level,now()
      from public.profiles p where p.id=new.user_id and p.pseudo is not null
    on conflict(user_id) do update set pseudo=excluded.pseudo,score=excluded.score,
      level=excluded.level,updated_at=excluded.updated_at;
  end if;
  return new;
end $$;
revoke all on function public.snake_publish_record() from public,anon,authenticated;
create trigger snake_record_publish after insert or update of best_score on public.snake_players
  for each row execute function public.snake_publish_record();
insert into public.snake_records(user_id,pseudo,score,level,updated_at)
  select s.user_id,p.pseudo,s.best_score,s.best_level,s.updated_at from public.snake_players s
  join public.profiles p on p.id=s.user_id where s.best_score>0 and p.pseudo is not null;
alter publication supabase_realtime add table public.snake_records;
notify pgrst,'reload schema';
commit;
