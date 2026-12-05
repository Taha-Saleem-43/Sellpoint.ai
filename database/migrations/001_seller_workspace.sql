begin;

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique default auth.uid() references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  currency text not null default 'PKR' check (currency = 'PKR'),
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  price numeric(12,2) not null check (price >= 0),
  archived boolean not null default false,
  unique (business_id,id)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  phone text not null default '' check (length(phone) <= 40),
  unique (business_id,id)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  customer_id uuid not null,
  status text not null default 'New' check (status in ('New','Confirmed','Processing','Dispatched','Delivered','Cancelled','Returned')),
  total numeric(14,2) not null check (total >= 0),
  created_at timestamptz not null default now(),
  foreign key (business_id,customer_id) references public.customers (business_id,id),
  unique (business_id,id)
);

create table public.order_items (
  business_id uuid not null,
  order_id uuid not null,
  product_id uuid not null,
  product_name text not null,
  unit_price numeric(12,2) not null,
  quantity integer not null check (quantity between 1 and 999),
  primary key (order_id,product_id),
  foreign key (business_id,order_id) references public.orders (business_id,id) on delete cascade,
  foreign key (business_id,product_id) references public.products (business_id,id)
);

alter table public.businesses enable row level security;
create policy business_owner on public.businesses for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.businesses from public,anon,authenticated;
grant select, insert(name), update(name) on public.businesses to authenticated;

do $$
declare relation text;
begin
  foreach relation in array array['products','customers','orders','order_items'] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('create policy owner_access on public.%I to authenticated using
      (business_id in (select id from public.businesses where owner_id = (select auth.uid())))', relation);
    execute format('revoke all on public.%I from public,anon,authenticated', relation);
    execute format('grant select on public.%I to authenticated', relation);
  end loop;
end $$;
grant insert(business_id,name,price), update(name,price,archived) on public.products to authenticated;
grant insert(business_id,name,phone), update(name,phone) on public.customers to authenticated;
grant update(status) on public.orders to authenticated;
create index orders_recent on public.orders(business_id,created_at desc);

-- The authenticated client cannot write totals or snapshots directly.
create function public.record_order(shop uuid, buyer uuid, items jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  result uuid;
  item record;
  product public.products%rowtype;
  amount numeric := 0;
begin
  if not exists (select 1 from public.businesses where id = shop and owner_id = auth.uid())
    or not exists (select 1 from public.customers where business_id = shop and id = buyer)
    then raise exception 'Invalid workspace or customer' using errcode = '22023'; end if;
  if items is null or jsonb_typeof(items) <> 'array' or jsonb_array_length(items) not between 1 and 50
    then raise exception 'Invalid items' using errcode = '22023'; end if;
  insert into public.orders(business_id,customer_id,total) values(shop,buyer,0) returning id into result;
  for item in select * from jsonb_to_recordset(items) as line(product_id uuid,quantity integer) loop
    select * into strict product from public.products
      where business_id = shop and id = item.product_id and not archived for share;
    insert into public.order_items values(shop,result,product.id,product.name,product.price,item.quantity);
    amount := amount + product.price * item.quantity;
  end loop;
  update public.orders set total = amount where id = result;
  return result;
end $$;
revoke all on function public.record_order(uuid,uuid,jsonb) from public,anon;
grant execute on function public.record_order(uuid,uuid,jsonb) to authenticated;
commit;
