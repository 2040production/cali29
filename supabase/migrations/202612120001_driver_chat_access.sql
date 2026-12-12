begin;

alter table public.order_chats
  add column if not exists tourneo_driver_id uuid,
  add column if not exists driver_last_read_at timestamptz;
create index if not exists order_chats_tourneo_driver_idx
  on public.order_chats(tourneo_driver_id,opened_at desc);

notify pgrst,'reload schema';
commit;
