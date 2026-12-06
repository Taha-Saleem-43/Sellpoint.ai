begin;
alter table public.orders add column payment_status text not null default 'Unrecorded'
  check (payment_status in ('Unrecorded','Unpaid','Partially paid','Paid','Refunded'));
grant update(payment_status) on public.orders to authenticated;

create table public.order_history (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  order_id uuid not null,
  status text not null,
  payment_status text not null,
  recorded_at timestamptz not null default now(),
  foreign key (business_id,order_id) references public.orders(business_id,id) on delete cascade
);
create index order_history_timeline on public.order_history(business_id,order_id,recorded_at);
alter table public.order_history enable row level security;
create policy history_owner on public.order_history for select to authenticated using
  (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.order_history from public,anon,authenticated;
grant select on public.order_history to authenticated;

-- Record existing orders as observed at migration time.
insert into public.order_history(business_id,order_id,status,payment_status)
  select business_id,id,status,payment_status from public.orders;
create function public.log_order_state() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.order_history(business_id,order_id,status,payment_status)
    values (new.business_id,new.id,new.status,new.payment_status);
  return new;
end $$;
revoke all on function public.log_order_state() from public, anon, authenticated;
create trigger order_created after insert on public.orders
  for each row execute function public.log_order_state();
create trigger order_changed after update of status,payment_status on public.orders
  for each row when (old.status is distinct from new.status or old.payment_status is distinct from new.payment_status)
  execute function public.log_order_state();
commit;
