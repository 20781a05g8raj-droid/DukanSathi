-- DukaanSathi Initial PostgreSQL Schema for Supabase
-- Includes RLS, private authorization helpers, indexes, triggers, and Storage policies.
-- Applied to project: gzrhlpmrwniosqkzgngo

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_bootstrap_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = (select auth.uid())
      and lower(u.email) = '20781a05g8raj@gmail.com'
      and u.email_confirmed_at is not null
  );
$$;

revoke all on function private.is_bootstrap_admin() from public, anon;
grant execute on function private.is_bootstrap_admin() to authenticated;

create table if not exists public.admins (
  uid uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select private.is_bootstrap_admin())
    or exists (
      select 1
      from public.admins a
      where a.uid = (select auth.uid())
    );
$$;

revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

create table if not exists public.profiles (
  uid uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Shopkeeper' check (char_length(display_name) between 1 and 120),
  email text not null default '' check (char_length(email) <= 160),
  mobile text not null default '' check (char_length(mobile) <= 32),
  role text not null default 'owner' check (role in ('owner', 'staff', 'admin')),
  active_shop_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_uid uuid not null references auth.users(id) on delete cascade,
  local_shop_id integer not null default 1 check (local_shop_id >= 0),
  name text not null check (char_length(name) between 1 and 160),
  address text not null default '' check (char_length(address) <= 240),
  phone text not null default '' check (char_length(phone) <= 32),
  pan text not null default '' check (char_length(pan) <= 32),
  logo_url text,
  plan text not null default 'Demo' check (plan in ('Demo', 'Basic', 'Standard')),
  plan_expiry date not null default ((now() at time zone 'Asia/Kathmandu')::date + 30),
  is_active boolean not null default true,
  language text not null default 'ne' check (language in ('ne', 'en')),
  owner_name text not null default '' check (char_length(owner_name) <= 120),
  owner_mobile text not null default '' check (char_length(owner_mobile) <= 32),
  owner_email text not null default '' check (char_length(owner_email) <= 160),
  claimed boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add constraint fk_profiles_active_shop
  foreign key (active_shop_id) references public.shops(id) on delete set null;

create index if not exists idx_profiles_active_shop_id on public.profiles(active_shop_id);
create index if not exists idx_shops_owner_uid on public.shops(owner_uid);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  owner_uid uuid not null references auth.users(id) on delete cascade,
  local_id bigint not null,
  client_uuid text unique,
  name text not null check (char_length(name) between 1 and 160),
  company text not null default '' check (char_length(company) <= 100),
  sku text not null check (char_length(sku) between 1 and 64),
  photo_url text,
  cost_price_paisa bigint not null check (cost_price_paisa >= 0),
  sell_price_paisa bigint not null check (sell_price_paisa >= 0),
  stock double precision not null default 0 check (stock >= 0),
  low_stock_limit double precision not null default 5 check (low_stock_limit >= 0),
  unit text not null default 'piece' check (unit in ('piece', 'kg', 'litre', 'packet')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, local_id)
);

create index if not exists idx_products_shop_active on public.products(shop_id, is_active);
create index if not exists idx_products_owner_uid on public.products(owner_uid);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  owner_uid uuid not null references auth.users(id) on delete cascade,
  product_local_id bigint not null,
  client_uuid text unique,
  supplier_name text not null default '' check (char_length(supplier_name) <= 160),
  qty double precision not null check (qty > 0),
  cost_price_paisa bigint not null check (cost_price_paisa >= 0),
  total_cost_paisa bigint not null check (total_cost_paisa >= 0),
  npt_date date not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_purchases_shop_date on public.purchases(shop_id, npt_date);
create index if not exists idx_purchases_owner_uid on public.purchases(owner_uid);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  owner_uid uuid not null references auth.users(id) on delete cascade,
  local_id bigint not null,
  name text not null check (char_length(name) between 1 and 120),
  mobile text not null check (char_length(mobile) between 1 and 32),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, mobile),
  unique (shop_id, local_id)
);

create index if not exists idx_customers_shop_active on public.customers(shop_id, is_active);
create index if not exists idx_customers_owner_uid on public.customers(owner_uid);

create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  owner_uid uuid not null references auth.users(id) on delete cascade,
  local_id bigint not null,
  client_uuid text unique,
  bill_no text not null check (char_length(bill_no) between 1 and 48),
  npt_date date not null,
  customer_local_id bigint,
  customer_name text not null default '' check (char_length(customer_name) <= 120),
  customer_mobile text not null default '' check (char_length(customer_mobile) <= 32),
  payment_type text not null check (payment_type in ('Cash', 'eSewa', 'Khalti', 'Udhaar')),
  record_type text not null default 'bill' check (record_type in ('bill', 'record')),
  total_paisa bigint not null check (total_paisa >= 0),
  paid_paisa bigint not null default 0 check (paid_paisa >= 0),
  due_paisa bigint not null default 0 check (due_paisa >= 0),
  paid_payment_type text check (paid_payment_type is null or paid_payment_type in ('Cash', 'eSewa', 'Khalti')),
  profit_paisa bigint not null default 0,
  is_cancelled boolean not null default false,
  cancel_reason text not null default '' check (char_length(cancel_reason) <= 240),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (paid_paisa + due_paisa = total_paisa),
  unique (shop_id, local_id),
  unique (shop_id, bill_no)
);

create index if not exists idx_bills_shop_date on public.bills(shop_id, npt_date, is_cancelled);
create index if not exists idx_bills_owner_uid on public.bills(owner_uid);

create table if not exists public.bill_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  bill_id uuid not null references public.bills(id) on delete cascade,
  owner_uid uuid not null references auth.users(id) on delete cascade,
  product_local_id bigint not null,
  product_name text not null check (char_length(product_name) between 1 and 160),
  unit text not null check (char_length(unit) between 1 and 32),
  qty double precision not null check (qty > 0),
  rate_paisa bigint not null,
  cost_rate_paisa bigint not null,
  amount_paisa bigint not null,
  profit_paisa bigint not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_bill_items_bill_id on public.bill_items(bill_id);
create index if not exists idx_bill_items_shop_id on public.bill_items(shop_id);
create index if not exists idx_bill_items_owner_uid on public.bill_items(owner_uid);

create table if not exists public.udhaar_entries (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  owner_uid uuid not null references auth.users(id) on delete cascade,
  local_id bigint not null,
  client_uuid text unique,
  customer_local_id bigint not null,
  bill_local_id bigint,
  bill_no text,
  type text not null check (type in ('liya', 'jama')),
  amount_paisa bigint not null check (amount_paisa > 0),
  payment_type text not null check (payment_type in ('Cash', 'eSewa', 'Khalti', 'Udhaar')),
  note text not null default '' check (char_length(note) <= 240),
  npt_date date not null,
  is_cancelled boolean not null default false,
  created_at timestamptz not null default now(),
  unique (shop_id, local_id)
);

create index if not exists idx_udhaar_shop_customer on public.udhaar_entries(shop_id, customer_local_id, is_cancelled);
create index if not exists idx_udhaar_owner_uid on public.udhaar_entries(owner_uid);

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger trg_shops_updated_at before update on public.shops
  for each row execute function private.set_updated_at();
create trigger trg_products_updated_at before update on public.products
  for each row execute function private.set_updated_at();
create trigger trg_customers_updated_at before update on public.customers
  for each row execute function private.set_updated_at();
create trigger trg_bills_updated_at before update on public.bills
  for each row execute function private.set_updated_at();

grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.admins,
  public.profiles,
  public.shops,
  public.products,
  public.purchases,
  public.customers,
  public.bills,
  public.bill_items,
  public.udhaar_entries
to authenticated;

alter table public.admins enable row level security;
alter table public.profiles enable row level security;
alter table public.shops enable row level security;
alter table public.products enable row level security;
alter table public.purchases enable row level security;
alter table public.customers enable row level security;
alter table public.bills enable row level security;
alter table public.bill_items enable row level security;
alter table public.udhaar_entries enable row level security;

create policy "admins_select_own_or_admin" on public.admins
  for select to authenticated
  using (uid = (select auth.uid()) or (select private.is_admin()));

create policy "admins_insert_self_bootstrap_or_admin" on public.admins
  for insert to authenticated
  with check ((select private.is_admin()) or (uid = (select auth.uid()) and (select private.is_bootstrap_admin())));

create policy "admins_delete_admin" on public.admins
  for delete to authenticated
  using ((select private.is_admin()));

create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (uid = (select auth.uid()) or (select private.is_admin()));

create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check (uid = (select auth.uid()) and (role <> 'admin' or (select private.is_admin())));

create policy "profiles_update_own_or_admin" on public.profiles
  for update to authenticated
  using (uid = (select auth.uid()) or (select private.is_admin()))
  with check (
    (uid = (select auth.uid()) and (role <> 'admin' or (select private.is_admin())))
    or (select private.is_admin())
  );

create policy "shops_select_owner_or_admin" on public.shops
  for select to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "shops_insert_owner_or_admin" on public.shops
  for insert to authenticated
  with check (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "shops_update_owner_or_admin" on public.shops
  for update to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()))
  with check (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "shops_delete_admin" on public.shops
  for delete to authenticated
  using ((select private.is_admin()));

create policy "products_select_owner_or_admin" on public.products
  for select to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "products_insert_owner_or_admin" on public.products
  for insert to authenticated
  with check (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "products_update_owner_or_admin" on public.products
  for update to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()))
  with check (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "products_delete_owner_or_admin" on public.products
  for delete to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "purchases_select_owner_or_admin" on public.purchases
  for select to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "purchases_insert_owner_or_admin" on public.purchases
  for insert to authenticated
  with check (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "customers_select_owner_or_admin" on public.customers
  for select to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "customers_insert_owner_or_admin" on public.customers
  for insert to authenticated
  with check (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "customers_update_owner_or_admin" on public.customers
  for update to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()))
  with check (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "customers_delete_owner_or_admin" on public.customers
  for delete to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "bills_select_owner_or_admin" on public.bills
  for select to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "bills_insert_owner_or_admin" on public.bills
  for insert to authenticated
  with check (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "bills_update_owner_or_admin" on public.bills
  for update to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()))
  with check (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "bill_items_select_owner_or_admin" on public.bill_items
  for select to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "bill_items_insert_owner_or_admin" on public.bill_items
  for insert to authenticated
  with check (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "udhaar_entries_select_owner_or_admin" on public.udhaar_entries
  for select to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "udhaar_entries_insert_owner_or_admin" on public.udhaar_entries
  for insert to authenticated
  with check (owner_uid = (select auth.uid()) or (select private.is_admin()));

create policy "udhaar_entries_update_owner_or_admin" on public.udhaar_entries
  for update to authenticated
  using (owner_uid = (select auth.uid()) or (select private.is_admin()))
  with check (owner_uid = (select auth.uid()) or (select private.is_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-assets', 'shop-assets', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "shop_assets_select_public" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'shop-assets');

create policy "shop_assets_insert_owner" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'shop-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "shop_assets_update_owner" on storage.objects
  for update to authenticated
  using (bucket_id = 'shop-assets' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'shop-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "shop_assets_delete_owner" on storage.objects
  for delete to authenticated
  using (bucket_id = 'shop-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
