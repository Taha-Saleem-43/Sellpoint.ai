begin;

create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  customer_id uuid not null,
  message text not null check (length(trim(message)) between 1 and 2000),
  reply text not null default '' check (length(reply) <= 2000),
  review text not null default 'Open' check (review in ('Open','Approved','Rejected')),
  created_at timestamptz not null default now(),
  check (review <> 'Approved' or length(trim(reply)) > 0),
  foreign key (business_id,customer_id) references public.customers(business_id,id) on delete cascade
);
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  customer_id uuid not null,
  title text not null check (length(trim(title)) between 1 and 120),
  due_at timestamptz not null,
  completed boolean not null default false,
  foreign key (business_id,customer_id) references public.customers(business_id,id) on delete cascade
);
alter table public.enquiries enable row level security;
alter table public.reminders enable row level security;
create policy owner_access on public.enquiries to authenticated using
  (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
create policy owner_access on public.reminders to authenticated using
  (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.enquiries, public.reminders from public, anon, authenticated;
grant select, insert(business_id,customer_id,message), update(reply,review) on public.enquiries to authenticated;
grant select, insert(business_id,customer_id,title,due_at), update(completed) on public.reminders to authenticated;
create index enquiries_recent on public.enquiries(business_id,created_at desc);
create index reminders_due on public.reminders(business_id,due_at);
commit;
