-- Sagar Traders: tables, constraints and security.
-- All money is stored in paise (1 rupee = 100 paise) as whole numbers, so totals never drift.
-- The browser never talks to the database. Every read and write goes through the Next.js server,
-- so anon/authenticated get no access at all and row level security is on everywhere as a second lock.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create table public.settings (
  id smallint primary key default 1 check (id = 1),
  business_name text not null default 'Sagar Traders',
  owner_name text not null default '',
  phone text not null default '',
  whatsapp text not null default '',
  email text not null default '',
  address_en text not null default '',
  address_hi text not null default '',
  about_en text not null default '',
  about_hi text not null default '',
  gstin text not null default '',
  pan text not null default '',
  map_url text not null default '',
  hours_en text not null default '',
  hours_hi text not null default '',
  service_area_en text not null default '',
  service_area_hi text not null default '',
  service_pincodes text[] not null default '{}',
  cod_min_percent int not null default 20 check (cod_min_percent between 20 and 100),
  gateway_fee_bp int not null default 236 check (gateway_fee_bp between 0 and 1000), -- basis points, 236 = 2.36%
  orders_open boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 1),
  name_hi text not null default '',
  contact_name text not null default '',
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  address text not null default '',
  gstin text not null default '',
  upi_id text not null default '',
  bank_name text not null default '',
  bank_account text not null default '',
  bank_ifsc text not null default '',
  delivery_fee bigint not null default 0 check (delivery_fee >= 0),
  offers_urgent boolean not null default true,
  urgent_fee bigint not null default 0 check (urgent_fee >= 0),   -- added on top of delivery_fee
  normal_hours int not null default 48 check (normal_hours between 1 and 720),
  urgent_hours int not null default 12 check (urgent_hours between 1 and 720),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'customer' check (role in ('customer','supplier','admin')),
  full_name text not null check (length(trim(full_name)) > 0),
  phone text not null unique check (phone ~ '^[6-9][0-9]{9}$'),
  phone_verified boolean not null default false,
  locale text not null default 'en' check (locale in ('en','hi')),
  supplier_id uuid references public.suppliers(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((role = 'supplier') = (supplier_id is not null))
);
create index on public.profiles (role) where is_active;
create index on public.profiles (supplier_id) where supplier_id is not null;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_en text not null,
  name_hi text not null,
  sort int not null default 100
);

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id),
  name_en text not null check (length(trim(name_en)) > 1),
  name_hi text not null default '',
  brand text not null default '',
  unit text not null check (unit in ('bag','piece','kg','tonne','quintal','cft','sqft','litre','bucket','truck','bundle','metre')),
  keywords text not null default '',
  description_en text not null default '',
  description_hi text not null default '',
  hsn text not null default '',
  gst_rate numeric(4,2) not null default 18 check (gst_rate between 0 and 40),
  image_url text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_text text generated always as (lower(name_en || ' ' || name_hi || ' ' || brand || ' ' || keywords)) stored
);
create index on public.materials (category_id);

-- One supplier's rate for one material. Sell price is always supplier rate + commission.
create table public.offers (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id),
  material_id uuid not null references public.materials(id),
  supplier_rate bigint not null check (supplier_rate > 0 and supplier_rate <= 100000000),
  commission bigint not null default 0 check (commission >= 0 and commission <= 100000000),
  sell_price bigint generated always as (supplier_rate + commission) stored,
  min_qty numeric(12,2) not null default 1 check (min_qty > 0),
  in_stock boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (supplier_id, material_id)
);
create index on public.offers (material_id) where is_active;

create table public.rate_history (
  id bigint generated always as identity primary key,
  offer_id uuid not null references public.offers(id) on delete cascade,
  supplier_rate bigint not null,
  commission bigint not null,
  changed_at timestamptz not null default now()
);
create index on public.rate_history (offer_id, changed_at desc);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id),
  settled_until date not null,
  order_count int not null,
  goods_amount bigint not null,
  delivery_amount bigint not null,
  cash_with_supplier bigint not null,
  net_amount bigint not null,          -- negative means the supplier paid Sagar Traders
  method text not null check (method in ('upi','neft','imps','rtgs','cash','cheque','adjusted')),
  reference text not null default '',
  note text not null default '',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index on public.settlements (supplier_id, created_at desc);

create sequence public.order_no_seq start 1001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique default ('ST' || nextval('public.order_no_seq')),
  customer_id uuid not null references public.profiles(id),
  supplier_id uuid not null references public.suppliers(id),
  status text not null default 'pending_payment'
    check (status in ('pending_payment','placed','accepted','dispatched','delivered','rejected','cancelled')),
  payment_mode text not null check (payment_mode in ('full','cod')),
  delivery_type text not null check (delivery_type in ('normal','urgent')),
  items_total bigint not null check (items_total > 0),
  supplier_total bigint not null check (supplier_total > 0),
  commission_total bigint not null check (commission_total >= 0),
  delivery_fee bigint not null default 0 check (delivery_fee >= 0),
  total bigint not null,
  pay_now bigint not null check (pay_now > 0),
  paid bigint not null default 0 check (paid >= 0),
  refunded bigint not null default 0 check (refunded >= 0),  -- includes refunds still being processed
  cash_with_supplier bigint not null default 0,
  refund_due bigint generated always as (
    case when status in ('cancelled','rejected') then paid - refunded
         else greatest(paid - refunded - total, 0) end) stored,
  contact_name text not null,
  contact_phone text not null check (contact_phone ~ '^[6-9][0-9]{9}$'),
  address text not null,
  landmark text not null default '',
  pincode text not null,
  note text not null default '',
  buyer_gstin text not null default '',
  delivery_code text not null,
  code_attempts int not null default 0,
  cancel_reason text not null default '',
  idempotency_key uuid not null,
  settlement_id uuid references public.settlements(id),
  created_at timestamptz not null default now(),
  placed_at timestamptz,
  delivered_at timestamptz,
  unique (customer_id, idempotency_key),
  check (total = items_total + delivery_fee),
  check (items_total = supplier_total + commission_total),
  check (pay_now <= total),
  check (refunded <= paid)
);
create index on public.orders (customer_id, created_at desc);
create index on public.orders (supplier_id, created_at desc);
create index on public.orders (status, created_at desc);
create index on public.orders (supplier_id, delivered_at) where status = 'delivered' and settlement_id is null;

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  offer_id uuid not null references public.offers(id),
  name_en text not null,
  name_hi text not null,
  brand text not null,
  unit text not null,
  hsn text not null,
  gst_rate numeric(4,2) not null,
  qty numeric(12,2) not null check (qty > 0),
  sell_price bigint not null,
  supplier_rate bigint not null,
  commission bigint not null,
  line_total bigint not null,
  line_supplier bigint not null
);
create index on public.order_items (order_id);

create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  status text not null,
  actor_role text not null,
  actor_id uuid,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index on public.order_events (order_id, id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  kind text not null check (kind in ('advance','full','balance','cash')),
  status text not null default 'created' check (status in ('created','captured')),
  amount bigint not null check (amount > 0),
  method text not null default '',
  rzp_order_id text unique,
  rzp_payment_id text unique,
  gateway_fee bigint not null default 0,
  refunded bigint not null default 0 check (refunded >= 0),
  collected_by text check (collected_by in ('supplier','admin')),
  created_at timestamptz not null default now(),
  captured_at timestamptz,
  check (refunded <= amount),
  check ((kind = 'cash') = (rzp_order_id is null))
);
create index on public.payments (order_id);
create unique index one_open_payment_per_order on public.payments (order_id) where status = 'created';

create table public.refunds (
  id uuid primary key default gen_random_uuid(),   -- also the Razorpay idempotency key
  payment_id uuid not null references public.payments(id),
  order_id uuid not null references public.orders(id),
  amount bigint not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending','processed','failed')),
  rzp_refund_id text unique,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.refunds (order_id);

create table public.invoice_counters (fy text primary key, last_no int not null default 0);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id),
  invoice_no text not null unique,
  token text not null unique default (replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','')),
  snapshot jsonb not null,
  issued_at timestamptz not null default now(),
  customer_sent_at timestamptz,
  supplier_sent_at timestamptz,
  send_error text not null default ''
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id),
  supplier_id uuid not null references public.suppliers(id),
  customer_id uuid not null references public.profiles(id),
  rating int not null check (rating between 1 and 5),
  comment text not null default '' check (length(comment) <= 1000),
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.reviews (supplier_id) where not is_hidden;

create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (user_id);

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  params jsonb not null default '{}',
  url text not null default '/',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, id desc);

create table public.otps (
  phone text not null,
  purpose text not null check (purpose in ('signup','reset')),
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  primary key (phone, purpose)
);

create table public.rate_limits (
  key text primary key,
  hits int not null,
  resets_at timestamptz not null
);

-- Views ---------------------------------------------------------------------------------------

create view public.supplier_ratings with (security_invoker = true) as
  select supplier_id, round(avg(rating), 1) as rating, count(*)::int as review_count
  from public.reviews where not is_hidden group by supplier_id;

-- What clients may see. Supplier rate and commission are deliberately not in this view.
create view public.public_offers with (security_invoker = true) as
  select o.id, o.material_id, o.supplier_id, o.sell_price, o.min_qty, o.in_stock, o.updated_at,
         m.name_en, m.name_hi, m.brand, m.unit, m.image_url, c.slug as category_slug,
         s.name as supplier_name, s.name_hi as supplier_name_hi, s.address as supplier_address,
         s.delivery_fee, s.offers_urgent, s.urgent_fee, s.normal_hours, s.urgent_hours,
         coalesce(r.rating, 0)::float as rating, coalesce(r.review_count, 0) as review_count
  from public.offers o
  join public.materials m on m.id = o.material_id and m.is_active
  join public.categories c on c.id = m.category_id
  join public.suppliers s on s.id = o.supplier_id and s.is_active
  left join public.supplier_ratings r on r.supplier_id = s.id
  where o.is_active;

create view public.admin_offers with (security_invoker = true) as
  select o.*, m.name_en, m.name_hi, m.brand, m.unit, s.name as supplier_name
  from public.offers o
  join public.materials m on m.id = o.material_id
  join public.suppliers s on s.id = o.supplier_id;

create view public.order_list with (security_invoker = true) as
  select o.*, s.name as supplier_name, s.name_hi as supplier_name_hi, s.phone as supplier_phone,
         p.full_name as customer_name, p.phone as customer_phone, p.locale as customer_locale,
         i.invoice_no, i.token as invoice_token, i.customer_sent_at, i.supplier_sent_at, i.send_error,
         (select string_agg(x.name_en, ', ') from public.order_items x where x.order_id = o.id) as items_en,
         (select string_agg(coalesce(nullif(x.name_hi,''), x.name_en), ', ') from public.order_items x where x.order_id = o.id) as items_hi
  from public.orders o
  join public.suppliers s on s.id = o.supplier_id
  join public.profiles p on p.id = o.customer_id
  left join public.invoices i on i.order_id = o.id;

create view public.review_list with (security_invoker = true) as
  select r.*, s.name as supplier_name, s.name_hi as supplier_name_hi, p.full_name as customer_name, o.order_no
  from public.reviews r
  join public.suppliers s on s.id = r.supplier_id
  join public.profiles p on p.id = r.customer_id
  join public.orders o on o.id = r.order_id;

insert into public.settings (id, service_area_en, service_area_hi, service_pincodes) values
  (1, 'Raipur, Chhattisgarh', 'रायपुर, छत्तीसगढ़',
   array['492001','492003','492004','492005','492006','492007','492008','492009','492010','492012','492013','492014','492015']);
