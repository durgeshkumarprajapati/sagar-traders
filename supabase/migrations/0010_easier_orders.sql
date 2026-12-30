-- Saved sites, a chosen delivery day, suppliers closing for a while and changing their own stock, and the supplier's dashboard.
-- Safe to run while the earlier version of the app is live: everything it uses keeps working.

alter table public.suppliers add column paused_at timestamptz;          -- set while the supplier is not taking new orders
alter table public.orders
  add column deliver_on date,                                            -- empty: as soon as possible
  add column deliver_slot text not null default '' check (deliver_slot in ('', 'morning', 'afternoon', 'evening'));

create table public.client_sites (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  label text not null check (length(trim(label)) between 1 and 40),
  contact_name text not null, contact_phone text not null, address text not null,
  landmark text not null default '', pincode text not null,
  created_at timestamptz not null default now()
);
create index on public.client_sites (customer_id, created_at);
alter table public.client_sites enable row level security;

-- "Rate updated" is shown to clients, so switching stock on or off must not change that date.
create or replace trigger t before update on public.offers for each row
  when (old.in_stock is not distinct from new.in_stock or old.supplier_rate <> new.supplier_rate or old.commission <> new.commission) execute function public.touch_updated_at();

-- A closed supplier's materials count as out of stock everywhere: search, prices, cart and checkout.
create or replace view public.public_offers with (security_invoker = true) as
  select o.id, o.material_id, o.supplier_id, o.sell_price, o.min_qty, (o.in_stock and s.paused_at is null) as in_stock, o.updated_at,
         m.name_en, m.name_hi, m.brand, m.unit, m.image_url, c.slug as category_slug,
         s.name as supplier_name, s.name_hi as supplier_name_hi, s.address as supplier_address,
         s.delivery_fee, s.offers_urgent, s.urgent_fee, s.normal_hours, s.urgent_hours,
         coalesce(r.rating, 0)::float as rating, coalesce(r.review_count, 0) as review_count,
         (s.paused_at is not null) as supplier_closed
  from public.offers o
  join public.materials m on m.id = o.material_id and m.is_active
  join public.categories c on c.id = m.category_id
  join public.suppliers s on s.id = o.supplier_id and s.is_active
  left join public.supplier_ratings r on r.supplier_id = s.id
  where o.is_active;

-- Rebuilt so it carries the two new order columns.
drop view public.order_list;
create view public.order_list with (security_invoker = true) as
  select o.*, s.name as supplier_name, s.name_hi as supplier_name_hi, s.phone as supplier_phone,
         p.full_name as customer_name, p.phone as customer_phone, p.locale as customer_locale,
         i.invoice_no, i.token as invoice_token, i.customer_sent_at, i.supplier_sent_at, i.send_error,
         (select string_agg(x.name_en, ', ') from public.order_items x where x.order_id = o.id) as items_en,
         (select string_agg(coalesce(nullif(x.name_hi,''), x.name_en), ', ') from public.order_items x where x.order_id = o.id) as items_hi
         , exists (select 1 from public.reviews r where r.order_id = o.id) as reviewed
         , case when o.status = 'placed' then (select max(e.created_at) from public.order_events e where e.order_id = o.id and e.status in ('placed','reassigned')) end as waiting_since
  from public.orders o
  join public.suppliers s on s.id = o.supplier_id
  join public.profiles p on p.id = o.customer_id
  left join public.invoices i on i.order_id = o.id;

create or replace function public.reassign_options(p_order uuid) returns table (
  supplier_id uuid, supplier_name text, supplier_phone text, goods bigint, delivery bigint, payout bigint, margin bigint)
language sql stable set search_path = '' as $$
  select s.id, s.name, s.phone, sum(round(i.qty * n.supplier_rate))::bigint, d.fee,
    (sum(round(i.qty * n.supplier_rate)) + d.fee)::bigint, (o.total - sum(round(i.qty * n.supplier_rate)) - d.fee)::bigint
  from public.orders o
  join public.order_items i on i.order_id = o.id
  join public.offers was on was.id = i.offer_id
  join public.suppliers s on s.id <> o.supplier_id and s.is_active and s.paused_at is null and (o.delivery_type = 'normal' or s.offers_urgent)
  cross join lateral (select s.delivery_fee + case when o.delivery_type = 'urgent' then s.urgent_fee else 0 end as fee) d
  left join public.offers n on n.supplier_id = s.id and n.material_id = was.material_id and n.is_active and n.in_stock
  where o.id = p_order
  group by o.id, s.id, d.fee
  having count(n.id) = count(*)
  order by 7 desc, s.name;
$$;

create or replace function public.place_order(p_customer uuid, p jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_set public.settings; v_sup public.suppliers; v_item record; v_off record;
  v_order uuid; v_total bigint := 0; v_supplier bigint := 0; v_line bigint; v_line_sup bigint;
  v_fee bigint; v_grand bigint; v_pay bigint; v_min bigint; v_lines jsonb := '[]';
  v_on date := nullif(p->>'deliver_on', '')::date; v_slot text := coalesce(p->>'deliver_slot', '');
begin
  select id into v_order from public.orders
    where customer_id = p_customer and idempotency_key = (p->>'idempotency_key')::uuid;
  if found then return v_order; end if;

  select * into v_set from public.settings where id = 1;
  if not v_set.orders_open then raise exception 'ORDERS_CLOSED'; end if;
  if not exists (select 1 from public.service_pincodes where pincode = p->>'pincode' and is_active) then raise exception 'OUT_OF_AREA'; end if;

  select * into v_sup from public.suppliers where id = (p->>'supplier_id')::uuid and is_active;
  if not found then raise exception 'SUPPLIER_UNAVAILABLE'; end if;
  if v_sup.paused_at is not null then raise exception 'SUPPLIER_CLOSED'; end if;
  if p->>'delivery_type' = 'urgent' and not v_sup.offers_urgent then raise exception 'URGENT_UNAVAILABLE'; end if;
  if v_on is null then v_slot := '';
  -- a chosen day cannot be sooner than this supplier's normal delivery time, or more than 30 days away
  elsif p->>'delivery_type' <> 'normal' or v_slot not in ('', 'morning', 'afternoon', 'evening')
     or v_on < ((now() + make_interval(hours => v_sup.normal_hours)) at time zone 'Asia/Kolkata')::date
     or v_on > (now() at time zone 'Asia/Kolkata')::date + 30 then raise exception 'BAD_DELIVERY_DAY'; end if;
  if jsonb_array_length(p->'items') not between 1 and 50 then raise exception 'EMPTY_CART'; end if;

  for v_item in
    select (x->>'offer_id')::uuid as offer_id, sum((x->>'qty')::numeric) as qty
    from jsonb_array_elements(p->'items') x group by 1
  loop
    select o.*, m.unit, m.is_active as m_active into v_off
      from public.offers o join public.materials m on m.id = o.material_id
      where o.id = v_item.offer_id for share of o;
    if not found or v_off.supplier_id <> v_sup.id or not v_off.is_active or not v_off.m_active or not v_off.in_stock then
      raise exception 'ITEM_UNAVAILABLE';
    end if;
    if v_item.qty is null or v_item.qty <= 0 or v_item.qty > 1000000 or v_item.qty <> round(v_item.qty, 2)
       or (v_off.unit not in ('kg','tonne','quintal','cft','brass','sqft','litre','metre') and v_item.qty <> trunc(v_item.qty)) then
      raise exception 'BAD_QUANTITY';
    end if;
    if v_item.qty < v_off.min_qty then raise exception 'BELOW_MIN_QTY'; end if;
    v_line := round(v_item.qty * v_off.sell_price);
    v_line_sup := v_line - round(v_item.qty * v_off.commission);
    v_lines := v_lines || jsonb_build_object('offer_id', v_item.offer_id, 'qty', v_item.qty, 'line', v_line, 'line_sup', v_line_sup);
    v_total := v_total + v_line; v_supplier := v_supplier + v_line_sup;
  end loop;

  v_fee := v_sup.delivery_fee + case when p->>'delivery_type' = 'urgent' then v_sup.urgent_fee else 0 end;
  v_grand := v_total + v_fee;
  if v_grand <> (p->>'expected_total')::bigint then raise exception 'PRICE_CHANGED'; end if;

  if p->>'payment_mode' = 'full' then
    v_pay := v_grand;
  else
    -- at least the minimum percent, rounded up to a whole rupee
    v_min := least(v_grand, ceil(v_grand * v_set.cod_min_percent / 100.0 / 100) * 100);
    v_pay := (p->>'pay_now')::bigint;
    if v_pay is null or v_pay < v_min then raise exception 'ADVANCE_TOO_LOW'; end if;
    if v_pay > v_grand then raise exception 'ADVANCE_TOO_HIGH'; end if;
  end if;
  if v_pay < 100 then raise exception 'ORDER_TOO_SMALL'; end if;

  insert into public.orders (customer_id, supplier_id, payment_mode, delivery_type, items_total, supplier_total,
      commission_total, delivery_fee, supplier_delivery_fee, total, pay_now, contact_name, contact_phone, address, landmark, pincode,
      note, buyer_gstin, delivery_code, idempotency_key, deliver_on, deliver_slot)
  values (p_customer, v_sup.id, p->>'payment_mode', p->>'delivery_type', v_total, v_supplier,
      v_total - v_supplier, v_fee, v_fee, v_grand, v_pay, p->>'contact_name', p->>'contact_phone', p->>'address',
      coalesce(p->>'landmark',''), p->>'pincode', coalesce(p->>'note',''), coalesce(p->>'buyer_gstin',''),
      lpad((('x' || substr(replace(gen_random_uuid()::text,'-',''),1,7))::bit(28)::int % 10000)::text, 4, '0'),
      (p->>'idempotency_key')::uuid, v_on, v_slot)
  returning id into v_order;

  insert into public.order_items (order_id, offer_id, name_en, name_hi, brand, unit, hsn, gst_rate, qty,
      sell_price, supplier_rate, commission, line_total, line_supplier)
  select v_order, o.id, m.name_en, m.name_hi, m.brand, m.unit, m.hsn, m.gst_rate, l.qty,
      o.sell_price, o.supplier_rate, o.commission, l.line, l.line_sup
  from jsonb_to_recordset(v_lines) as l(offer_id uuid, qty numeric, line bigint, line_sup bigint) join public.offers o on o.id = l.offer_id join public.materials m on m.id = o.material_id;

  insert into public.order_events (order_id, status, actor_role, actor_id) values (v_order, 'pending_payment', 'customer', p_customer);
  return v_order;
exception when unique_violation then
  -- the same checkout was submitted twice at once
  select id into v_order from public.orders where customer_id = p_customer and idempotency_key = (p->>'idempotency_key')::uuid;
  if v_order is null then raise; end if;
  return v_order;
end $$;

-- What a supplier earned, sold and refused. Only their own rate is used: our commission and the client's price are never included.
-- Money counts on the day of delivery. Days are Indian days. p_from null means from the beginning.
create function public.supplier_dashboard(p_supplier uuid, p_from date, p_to date) returns jsonb
language sql stable set search_path = '' as $$
  with done as (
    select id, supplier_total + supplier_delivery_fee as earned, (delivered_at at time zone 'Asia/Kolkata')::date as day from public.orders
    where supplier_id = p_supplier and status = 'delivered'
      and (delivered_at at time zone 'Asia/Kolkata')::date <= p_to and (p_from is null or (delivered_at at time zone 'Asia/Kolkata')::date >= p_from)),
  asked as (
    select e.order_id, e.created_at as at, (select max(b.created_at) from public.order_events b where b.order_id = e.order_id and b.id < e.id and b.status in ('placed', 'reassigned')) as since
    from public.order_events e join public.profiles a on a.id = e.actor_id
    where e.status = 'accepted' and a.role = 'supplier' and a.supplier_id = p_supplier
      and (e.created_at at time zone 'Asia/Kolkata')::date <= p_to and (p_from is null or (e.created_at at time zone 'Asia/Kolkata')::date >= p_from))
  select jsonb_build_object(
    'first_day', (select min((delivered_at at time zone 'Asia/Kolkata')::date) from public.orders where supplier_id = p_supplier and status = 'delivered'),
    'received', (select count(*) from public.orders where supplier_id = p_supplier and placed_at is not null
        and (placed_at at time zone 'Asia/Kolkata')::date <= p_to and (p_from is null or (placed_at at time zone 'Asia/Kolkata')::date >= p_from)),
    'delivered', (select count(*) from done), 'earned', (select coalesce(sum(earned), 0) from done),
    'refused', (select count(*) from public.order_events e join public.profiles a on a.id = e.actor_id where e.status = 'rejected' and a.role = 'supplier' and a.supplier_id = p_supplier
        and (e.created_at at time zone 'Asia/Kolkata')::date <= p_to and (p_from is null or (e.created_at at time zone 'Asia/Kolkata')::date >= p_from)),
    'by_day', (select coalesce(jsonb_agg(to_jsonb(x) order by x.day), '[]') from (select day, count(*) as delivered, sum(earned) as earned from done group by day) x),
    'materials', (select coalesce(jsonb_agg(to_jsonb(x) order by x.value desc), '[]') from (
        select max(i.name_en) as name_en, max(i.name_hi) as name_hi, i.unit, sum(i.qty) as qty, sum(i.line_supplier) as value, count(distinct i.order_id) as orders
        from public.order_items i join done d on d.id = i.order_id join public.offers f on f.id = i.offer_id group by f.material_id, i.unit order by 5 desc limit 8) x),
    'rating', (select rating from public.supplier_ratings where supplier_id = p_supplier),
    'ratings', (select coalesce((select review_count from public.supplier_ratings where supplier_id = p_supplier), 0)),
    'accept_minutes', (select round((percentile_cont(0.5) within group (order by extract(epoch from at - since)) / 60)::numeric) from asked where since is not null));
$$;

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant all on all tables    in schema public to service_role;
grant execute on all functions in schema public to service_role;
