-- Bulk rate requests, problem reports, rate alerts and the client's site expenses.
-- This file only adds things. No existing table rule, view or function changes, so the version of the app that is live keeps working.

alter table public.orders add column site_id uuid references public.client_sites(id) on delete set null; -- the saved site, when one was chosen

-- 1. Bulk rates ---------------------------------------------------------------------------------------------
create table public.bulk_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  material_id uuid not null references public.materials(id),
  qty numeric(12,2) not null check (qty > 0 and qty <= 1000000),
  pincode text not null,
  needed_by date,
  note text not null default '',
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now()
);
create index on public.bulk_requests (customer_id, created_at desc);
create index on public.bulk_requests (status, created_at desc);

create table public.bulk_quotes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.bulk_requests(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id),
  supplier_rate bigint not null check (supplier_rate between 1 and 100000000),
  delivery_fee bigint not null check (delivery_fee between 0 and 100000000),
  commission bigint check (commission between 0 and 100000000),       -- set by the admin. The client pays supplier_rate + commission
  valid_until date not null,
  note text not null default '',
  status text not null default 'sent' check (status in ('sent', 'shared', 'declined')),
  reason text not null default '',
  created_at timestamptz not null default now(),
  unique (request_id, supplier_id),
  check (status <> 'shared' or commission is not null)
);
create index on public.bulk_quotes (supplier_id, created_at desc);
alter table public.orders add column bulk_quote_id uuid references public.bulk_quotes(id);
create index on public.orders (bulk_quote_id) where bulk_quote_id is not null;

-- The order made from a request, if it is still going. A cancelled or refunded one frees the request again.
create function public.bulk_order(p_request uuid) returns uuid language sql stable set search_path = '' as $$
  select o.id from public.orders o join public.bulk_quotes q on q.id = o.bulk_quote_id
  where q.request_id = p_request and o.status <> 'cancelled' and not (o.status = 'rejected' and o.refund_due = 0) order by o.created_at desc limit 1;
$$;

create view public.bulk_request_list with (security_invoker = true) as
  select r.*, m.name_en, m.name_hi, m.unit, m.image_url, m.category_id, c.slug as category_slug, p.full_name as customer_name, p.phone as customer_phone, p.locale as customer_locale,
         o.id as order_id, o.order_no, o.status as order_status,
         (select count(*) from public.bulk_quotes q where q.request_id = r.id and q.status = 'sent')::int as quotes_waiting,
         (select count(*) from public.bulk_quotes q where q.request_id = r.id and q.status = 'shared' and q.valid_until >= (now() at time zone 'Asia/Kolkata')::date)::int as quotes_shared
  from public.bulk_requests r
  join public.materials m on m.id = r.material_id
  join public.categories c on c.id = m.category_id
  join public.profiles p on p.id = r.customer_id
  left join public.orders o on o.id = public.bulk_order(r.id);

-- Suppliers are asked when they sell something of the same kind.
create function public.bulk_suppliers(p_material uuid) returns table (supplier_id uuid) language sql stable set search_path = '' as $$
  select distinct f.supplier_id from public.offers f join public.materials m on m.id = f.material_id join public.suppliers s on s.id = f.supplier_id
  where f.is_active and s.is_active and m.category_id = (select category_id from public.materials where id = p_material);
$$;

create function public.send_bulk_quote(p_user uuid, p_request uuid, p_rate bigint, p_delivery bigint, p_days int, p_note text) returns uuid
language plpgsql set search_path = '' as $$
declare v_sup uuid; r public.bulk_requests; v_id uuid;
begin
  select p.supplier_id into v_sup from public.profiles p join public.suppliers s on s.id = p.supplier_id where p.id = p_user and p.role = 'supplier' and p.is_active and s.is_active;
  if v_sup is null then raise exception 'NOT_ALLOWED'; end if;
  select * into r from public.bulk_requests where id = p_request for update;
  if not found or r.status <> 'open' or public.bulk_order(r.id) is not null then raise exception 'BULK_CLOSED'; end if;
  if not exists (select 1 from public.bulk_suppliers(r.material_id) x where x.supplier_id = v_sup) then raise exception 'NOT_ALLOWED'; end if;
  if p_days is null or p_days not between 1 and 15 then raise exception 'BAD_VALID_DAYS'; end if;
  insert into public.bulk_quotes (request_id, supplier_id, supplier_rate, delivery_fee, valid_until, note)
  values (r.id, v_sup, p_rate, p_delivery, (now() at time zone 'Asia/Kolkata')::date + p_days, coalesce(p_note, ''))
  on conflict (request_id, supplier_id) do update set supplier_rate = excluded.supplier_rate, delivery_fee = excluded.delivery_fee, valid_until = excluded.valid_until,
    note = excluded.note, status = 'sent', commission = null, reason = '', created_at = now()   -- a changed quote goes to the admin again
  returning id into v_id;
  return v_id;
end $$;

-- The admin adds a commission and shows the quote to the client, or turns it down (p_commission null) with a reason.
create function public.answer_bulk_quote(p_admin uuid, p_quote uuid, p_commission bigint, p_reason text) returns void
language plpgsql set search_path = '' as $$
declare q public.bulk_quotes; r public.bulk_requests;
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin' and is_active) then raise exception 'NOT_ALLOWED'; end if;
  select b.* into r from public.bulk_requests b join public.bulk_quotes x on x.request_id = b.id where x.id = p_quote for update of b;
  if not found or r.status <> 'open' or public.bulk_order(r.id) is not null then raise exception 'BULK_CLOSED'; end if;
  select * into q from public.bulk_quotes where id = p_quote for update;
  if p_commission is null then
    if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'REASON_REQUIRED'; end if;
    update public.bulk_quotes set status = 'declined', commission = null, reason = trim(p_reason) where id = q.id;
  else
    if q.valid_until < (now() at time zone 'Asia/Kolkata')::date then raise exception 'QUOTE_EXPIRED'; end if;
    update public.bulk_quotes set status = 'shared', commission = p_commission, reason = '' where id = q.id;
  end if;
end $$;

-- The client accepts a quote. Same payment rules as place_order(), at the agreed price, for the PIN code the supplier quoted for.
create function public.place_bulk_order(p_customer uuid, p jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare r public.bulk_requests; q public.bulk_quotes; v_set public.settings; v_sup public.suppliers; m public.materials;
  v_order uuid; v_offer uuid; v_goods bigint; v_sup_goods bigint; v_total bigint; v_pay bigint; v_min bigint;
  v_on date := nullif(p->>'deliver_on', '')::date; v_slot text := coalesce(p->>'deliver_slot', '');
begin
  select id into v_order from public.orders where customer_id = p_customer and idempotency_key = (p->>'idempotency_key')::uuid;
  if found then return v_order; end if;
  select b.* into r from public.bulk_requests b join public.bulk_quotes x on x.request_id = b.id
    where x.id = (p->>'quote_id')::uuid and b.customer_id = p_customer for update of b;
  if not found or r.status <> 'open' then raise exception 'BULK_CLOSED'; end if;
  -- the same checkout may have finished while this call was waiting for the lock
  select id into v_order from public.orders where customer_id = p_customer and idempotency_key = (p->>'idempotency_key')::uuid;
  if found then return v_order; end if;
  if public.bulk_order(r.id) is not null then raise exception 'BULK_ORDERED'; end if;
  select * into q from public.bulk_quotes where id = (p->>'quote_id')::uuid;
  if q.status <> 'shared' then raise exception 'QUOTE_CHANGED'; end if;
  if q.valid_until < (now() at time zone 'Asia/Kolkata')::date then raise exception 'QUOTE_EXPIRED'; end if;

  select * into v_set from public.settings where id = 1;
  if not v_set.orders_open then raise exception 'ORDERS_CLOSED'; end if;
  if p->>'pincode' is distinct from r.pincode then raise exception 'BULK_PIN'; end if;
  if not exists (select 1 from public.service_pincodes where pincode = r.pincode and is_active) then raise exception 'OUT_OF_AREA'; end if;
  select * into v_sup from public.suppliers where id = q.supplier_id and is_active;
  if not found then raise exception 'SUPPLIER_UNAVAILABLE'; end if;
  if v_sup.paused_at is not null then raise exception 'SUPPLIER_CLOSED'; end if;
  if v_on is null then v_slot := '';
  elsif v_slot not in ('', 'morning', 'afternoon', 'evening') or v_on < ((now() + make_interval(hours => v_sup.normal_hours)) at time zone 'Asia/Kolkata')::date
     or v_on > (now() at time zone 'Asia/Kolkata')::date + 30 then raise exception 'BAD_DELIVERY_DAY'; end if;

  select * into m from public.materials where id = r.material_id;
  v_goods := round(r.qty * (q.supplier_rate + q.commission)); v_sup_goods := v_goods - round(r.qty * q.commission); v_total := v_goods + q.delivery_fee;
  if v_total <> (p->>'expected_total')::bigint then raise exception 'QUOTE_CHANGED'; end if;
  if p->>'payment_mode' = 'full' then v_pay := v_total;
  else
    v_min := least(v_total, ceil(v_total * v_set.cod_min_percent / 100.0 / 100) * 100); v_pay := (p->>'pay_now')::bigint;
    if v_pay is null or v_pay < v_min then raise exception 'ADVANCE_TOO_LOW'; end if;
    if v_pay > v_total then raise exception 'ADVANCE_TOO_HIGH'; end if;
  end if;
  if v_pay < 100 then raise exception 'ORDER_TOO_SMALL'; end if;

  -- an order line needs a rate entry: a supplier without one for this material gets a hidden one
  insert into public.offers (supplier_id, material_id, supplier_rate, commission, is_active) values (q.supplier_id, r.material_id, q.supplier_rate, q.commission, false) on conflict (supplier_id, material_id) do nothing;
  select id into v_offer from public.offers where supplier_id = q.supplier_id and material_id = r.material_id;
  insert into public.orders (customer_id, supplier_id, payment_mode, delivery_type, items_total, supplier_total, commission_total, delivery_fee, supplier_delivery_fee, total, pay_now,
      contact_name, contact_phone, address, landmark, pincode, note, buyer_gstin, delivery_code, idempotency_key, deliver_on, deliver_slot, bulk_quote_id)
  values (p_customer, q.supplier_id, p->>'payment_mode', 'normal', v_goods, v_sup_goods, v_goods - v_sup_goods, q.delivery_fee, q.delivery_fee, v_total, v_pay,
      p->>'contact_name', p->>'contact_phone', p->>'address', coalesce(p->>'landmark', ''), r.pincode, coalesce(p->>'note', ''), coalesce(p->>'buyer_gstin', ''),
      lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 7))::bit(28)::int % 10000)::text, 4, '0'), (p->>'idempotency_key')::uuid, v_on, v_slot, q.id)
  returning id into v_order;
  insert into public.order_items (order_id, offer_id, name_en, name_hi, brand, unit, hsn, gst_rate, qty, sell_price, supplier_rate, commission, line_total, line_supplier)
  values (v_order, v_offer, m.name_en, m.name_hi, m.brand, m.unit, m.hsn, m.gst_rate, r.qty, q.supplier_rate + q.commission, q.supplier_rate, q.commission, v_goods, v_sup_goods);
  insert into public.order_events (order_id, status, actor_role, actor_id) values (v_order, 'pending_payment', 'customer', p_customer);
  return v_order;
end $$;

-- 2. Problems with a delivery -------------------------------------------------------------------------------
create table public.order_problems (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  kind text not null check (kind in ('short', 'damaged', 'wrong', 'other')),
  details text not null,
  photos text[] not null default '{}' check (cardinality(photos) <= 3),
  status text not null default 'open' check (status in ('open', 'resolved')),
  outcome text check (outcome in ('replacement', 'refund', 'no_action')),
  reply text not null default '',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index on public.order_problems (order_id);
create index on public.order_problems (status, created_at desc);
create unique index one_open_problem on public.order_problems (order_id) where status = 'open';

-- While the material is on its way, or up to 24 hours after delivery, as the refund policy says.
create function public.report_problem(p_customer uuid, p_order uuid, p_kind text, p_details text, p_photos text[]) returns uuid
language plpgsql set search_path = '' as $$
declare o public.orders; v_id uuid;
begin
  select * into o from public.orders where id = p_order and customer_id = p_customer for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.status not in ('dispatched', 'delivered') then raise exception 'STATUS_CHANGED'; end if;
  if o.status = 'delivered' and o.delivered_at < now() - interval '24 hours' then raise exception 'PROBLEM_LATE'; end if;
  if exists (select 1 from public.order_problems where order_id = o.id and status = 'open') then raise exception 'PROBLEM_OPEN'; end if;
  insert into public.order_problems (order_id, kind, details, photos) values (o.id, p_kind, p_details, p_photos) returning id into v_id;
  return v_id;
end $$;

create function public.resolve_problem(p_admin uuid, p_problem uuid, p_outcome text, p_reply text) returns uuid
language plpgsql set search_path = '' as $$
declare v_order uuid;
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin' and is_active) then raise exception 'NOT_ALLOWED'; end if;
  update public.order_problems set status = 'resolved', outcome = p_outcome, reply = p_reply, resolved_at = now() where id = p_problem and status = 'open' returning order_id into v_order;
  if v_order is null then raise exception 'STATUS_CHANGED'; end if;
  return v_order;
end $$;

-- 3. Rate alerts --------------------------------------------------------------------------------------------
create table public.price_alerts (
  customer_id uuid not null references public.profiles(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  last_price bigint,                                                          -- lowest rate when we last looked
  created_at timestamptz not null default now(),
  primary key (customer_id, material_id)
);
create index on public.price_alerts (material_id);

-- Called after a rate changes. Remembers the new lowest rate, and returns the people for whom it went down.
create function public.take_rate_drops(p_material uuid) returns table (customer_id uuid, locale text, old_price bigint, new_price bigint)
language sql set search_path = '' as $$
  with now_low as (select min(sell_price) as p from public.public_offers where material_id = p_material and in_stock),
  was as (select a.customer_id, a.last_price from public.price_alerts a where a.material_id = p_material),
  done as (update public.price_alerts a set last_price = n.p from now_low n where a.material_id = p_material and n.p is not null and a.last_price is distinct from n.p returning a.customer_id, n.p)
  select d.customer_id, c.locale::text, w.last_price, d.p from done d join was w on w.customer_id = d.customer_id join public.profiles c on c.id = d.customer_id
  where w.last_price > d.p and c.is_active;
$$;

-- 4. What a client spent, by order. Counted on the day of delivery, at what they paid. ----------------------
create function public.client_spending(p_customer uuid, p_from date, p_to date) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.day desc, x.order_no desc), '[]') from (
    select o.id, o.order_no, (o.delivered_at at time zone 'Asia/Kolkata')::date as day, s.name as supplier_name, s.name_hi as supplier_name_hi, o.address, o.pincode,
      w.id as site_id, w.label as site_label, o.delivery_fee, o.total,
      (select jsonb_agg(jsonb_build_object('name_en', i.name_en, 'name_hi', i.name_hi, 'unit', i.unit, 'qty', i.qty, 'rate', i.sell_price, 'amount', i.line_total) order by i.name_en) from public.order_items i where i.order_id = o.id) as items
    from public.orders o join public.suppliers s on s.id = o.supplier_id
    left join lateral (select c.id, c.label from public.client_sites c where c.customer_id = o.customer_id and (c.id = o.site_id or (o.site_id is null and c.address = o.address and c.pincode = o.pincode)) order by c.created_at limit 1) w on true
    where o.customer_id = p_customer and o.status = 'delivered'
      and (o.delivered_at at time zone 'Asia/Kolkata')::date <= p_to and (p_from is null or (o.delivered_at at time zone 'Asia/Kolkata')::date >= p_from)
    order by o.delivered_at desc limit 2000) x;
$$;

alter table public.bulk_requests  enable row level security;
alter table public.bulk_quotes    enable row level security;
alter table public.order_problems enable row level security;
alter table public.price_alerts   enable row level security;
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant all on all tables    in schema public to service_role;
grant execute on all functions in schema public to service_role;
