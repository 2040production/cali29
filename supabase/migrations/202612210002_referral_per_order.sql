begin;
lock table public.orders in share row exclusive mode;
-- Keep the primary key on order_id to make repeated delivery events idempotent.
alter table cali29_referrals.credits drop constraint if exists credits_member_id_key;
create index if not exists credits_by_member on cali29_referrals.credits(member_id,awarded_at desc);
create or replace function cali29_referrals.delivery() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='completed' and new.payment_status::text is distinct from 'refunded'
 and new.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc' then
   insert into cali29_referrals.credits(order_id,member_id)
    select new.id,m.member_id from cali29_referrals.members m
    where m.member_id=new.customer_id and new.created_at>=m.joined_at
    on conflict do nothing;
 else
   delete from cali29_referrals.credits where order_id=new.id;
 end if;
 return new;
end $$;

insert into cali29_referrals.credits(order_id,member_id)
select o.id,m.member_id from public.orders o
join cali29_referrals.members m on m.member_id=o.customer_id
where o.shop_id='5a2d6373-8f06-4fb9-ac90-a87d237a8cbc'
and o.created_at>=m.joined_at and o.status='completed'
and o.payment_status::text is distinct from 'refunded'
on conflict(order_id) do nothing;
commit;
