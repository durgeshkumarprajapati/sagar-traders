-- Offers: first order, large order and regular client.
-- Nobody loses money: the supplier is always paid in full, and a discount only ever comes out of our own commission on that order,
-- after the payment fee and the share we keep. Safe to run while the earlier version of the app is live.

alter table public.settings
  add column offer_first_on boolean not null default true,
  add column offer_first_max bigint not null default 50000 check (offer_first_max between 0 and 10000000),
  add column offer_big_on boolean not null default true,
  add column offer_big_min bigint not null default 5000000 check (offer_big_min > 0),
  add column offer_big_max bigint not null default 100000 check (offer_big_max between 0 and 10000000),
  add column offer_loyal_on boolean not null default true,
  add column offer_loyal_orders int not null default 5 check (offer_loyal_orders between 1 and 100),
  add column offer_loyal_min bigint not null default 200000 check (offer_loyal_min >= 0),
  add column offer_loyal_off bigint not null default 20000 check (offer_loyal_off between 0 and 10000000),
  add column offer_keep_percent int not null default 25 check (offer_keep_percent between 0 and 100),   -- our share of what is left after the payment fee
  add column offers_until date;                                                                          -- empty: no end date

alter table public.orders
  add column discount bigint not null default 0 check (discount >= 0),
  add column offer_code text not null default '' check (offer_code in ('', 'first', 'big', 'loyal'));
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'public.orders'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%items_total + delivery_fee%' loop execute format('alter table public.orders drop constraint %I', c); end loop;
end $$;
alter table public.orders add constraint client_total_adds_up check (total = items_total + delivery_fee - discount);
create index on public.orders (contact_phone);
create index on public.orders (pincode);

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

-- The one offer an order gets: the one that saves the client most. Amounts are in paise.
-- p_fee is the normal delivery charge (the extra for urgent is never covered), p_total is the price before any discount.
create function public.order_offer(p_customer uuid, p_goods bigint, p_fee bigint, p_commission bigint, p_total bigint, p_phone text, p_address text, p_pincode text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare s public.settings; v_now timestamp := now() at time zone 'Asia/Kolkata'; v_month timestamptz; v_room bigint; v_code text := ''; v_best bigint := 0; v_amt bigint;
  v_meant boolean := false; v_held boolean := false; v_more bigint := 0; v_more_off bigint := 0; v_place text := lower(regexp_replace(coalesce(p_address, ''), '[[:space:][:punct:]]', '', 'g'));
begin
  select * into s from public.settings where id = 1;
  if s.offers_until < v_now::date then return jsonb_build_object('code', '', 'amount', 0, 'note', '', 'more', 0, 'more_off', 0); end if;
  v_month := date_trunc('month', v_now) at time zone 'Asia/Kolkata';
  v_room := greatest(floor((p_commission - ceil(p_total * s.gateway_fee_bp / 10000.0)) * (100 - s.offer_keep_percent) / 100.0), 0);

  if s.offer_big_on and p_fee > 0 then
    if p_goods >= s.offer_big_min then
      v_meant := true; v_amt := least(p_fee, s.offer_big_max, v_room) / 100 * 100;
      if v_amt >= 1000 then v_code := 'big'; v_best := v_amt; end if;
    elsif p_goods >= s.offer_big_min * 0.6 then
      -- only said when the same kind of order really would get it
      v_more_off := least(p_fee, s.offer_big_max, v_room * s.offer_big_min / p_goods) / 100 * 100;
      if v_more_off >= 1000 then v_more := s.offer_big_min - p_goods; end if;
    end if;
  end if;

  if s.offer_first_on and p_fee > 0 and not exists (select 1 from public.orders where customer_id = p_customer and status not in ('cancelled', 'pending_payment')) then
    if exists (select 1 from public.orders where customer_id = p_customer and status = 'pending_payment' and offer_code = 'first') then v_held := true;
    elsif not exists (select 1 from public.orders o where o.customer_id <> p_customer and (o.status not in ('cancelled', 'pending_payment') or (o.status = 'pending_payment' and o.offer_code = 'first'))
        and (o.contact_phone = p_phone or (length(v_place) >= 8 and o.pincode = p_pincode and lower(regexp_replace(o.address, '[[:space:][:punct:]]', '', 'g')) = v_place))) then
      v_meant := true; v_amt := least(p_fee, s.offer_first_max, v_room) / 100 * 100;
      if v_amt >= 1000 and v_amt > v_best then v_code := 'first'; v_best := v_amt; end if;
    end if;
  end if;

  if s.offer_loyal_on and (select count(*) from public.orders where customer_id = p_customer and status = 'delivered' and delivered_at >= v_month and items_total >= s.offer_loyal_min) >= s.offer_loyal_orders then
    if exists (select 1 from public.orders where customer_id = p_customer and status = 'pending_payment' and offer_code = 'loyal' and created_at >= v_month) then v_held := true;
    elsif not exists (select 1 from public.orders where customer_id = p_customer and status <> 'cancelled' and offer_code = 'loyal' and created_at >= v_month) then
      v_meant := true; v_amt := least(s.offer_loyal_off, v_room) / 100 * 100;
      if v_amt >= 1000 and v_amt > v_best then v_code := 'loyal'; v_best := v_amt; end if;
    end if;
  end if;

  return jsonb_build_object('code', v_code, 'amount', v_best, 'note', case when v_best > 0 then '' when v_held then 'held' when v_meant then 'none' else '' end,
    'more', v_more, 'more_off', case when v_more > 0 then v_more_off else 0 end);
end $$;

-- What checkout shows before the client pays. Adds up the same way as place_order().
create function public.preview_offer(p_customer uuid, p jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare v_sup public.suppliers; g bigint; c bigint;
begin
  select * into v_sup from public.suppliers where id = (p->>'supplier_id')::uuid and is_active;
  select sum(round(x.qty * o.sell_price)), sum(round(x.qty * o.commission)) into g, c
    from (select (i->>'offer_id')::uuid as offer_id, sum((i->>'qty')::numeric) as qty from jsonb_array_elements(p->'items') i group by 1) x
    join public.offers o on o.id = x.offer_id and o.supplier_id = v_sup.id;
  if coalesce(g, 0) <= 0 then return jsonb_build_object('code', '', 'amount', 0, 'note', '', 'more', 0, 'more_off', 0); end if;
  return public.order_offer(p_customer, g, v_sup.delivery_fee, c, g + v_sup.delivery_fee + case when p->>'delivery_type' = 'urgent' then v_sup.urgent_fee else 0 end,
    p->>'contact_phone', p->>'address', p->>'pincode');
end $$;

-- For the admin: how often each offer was used since a day, what it gave away, and the commission left on those orders.
create function public.offers_used(p_from date) returns table (offer_code text, orders bigint, given bigint, kept bigint) language sql stable set search_path = '' as $$
  select o.offer_code, count(*), sum(o.discount)::bigint, sum(o.commission_total)::bigint from public.orders o
  where o.offer_code <> '' and o.status not in ('pending_payment', 'cancelled', 'rejected') and (o.created_at at time zone 'Asia/Kolkata')::date >= p_from group by 1;
$$;

create or replace function public.place_order(p_customer uuid, p jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_set public.settings; v_sup public.suppliers; v_item record; v_off record;
  v_order uuid; v_total bigint := 0; v_supplier bigint := 0; v_line bigint; v_line_sup bigint;
  v_fee bigint; v_grand bigint; v_pay bigint; v_min bigint; v_lines jsonb := '[]';
  v_off_amt bigint := 0; v_code text := ''; v_deal jsonb;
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
  if v_grand <> (p->>'expected_total')::bigint + coalesce((p->>'expected_discount')::bigint, 0) then raise exception 'PRICE_CHANGED'; end if;
  -- An app version from before the offers does not send expected_discount. It gets the normal price.
  if p ? 'expected_discount' then
    perform 1 from public.profiles where id = p_customer for no key update;   -- two orders at once cannot both take a one-time offer
    v_deal := public.order_offer(p_customer, v_total, v_sup.delivery_fee, v_total - v_supplier, v_grand, p->>'contact_phone', p->>'address', p->>'pincode');
    v_off_amt := (v_deal->>'amount')::bigint; v_code := v_deal->>'code';
    if v_off_amt <> (p->>'expected_discount')::bigint then raise exception 'OFFER_CHANGED'; end if;
    v_grand := v_grand - v_off_amt;
  end if;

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
      note, buyer_gstin, delivery_code, idempotency_key, deliver_on, deliver_slot, discount, offer_code)
  values (p_customer, v_sup.id, p->>'payment_mode', p->>'delivery_type', v_total, v_supplier,
      v_total - v_supplier - v_off_amt, v_fee, v_fee, v_grand, v_pay, p->>'contact_name', p->>'contact_phone', p->>'address',
      coalesce(p->>'landmark',''), p->>'pincode', coalesce(p->>'note',''), coalesce(p->>'buyer_gstin',''),
      lpad((('x' || substr(replace(gen_random_uuid()::text,'-',''),1,7))::bit(28)::int % 10000)::text, 4, '0'),
      (p->>'idempotency_key')::uuid, v_on, v_slot, v_off_amt, v_code)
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

create or replace function public.issue_invoice(p_order uuid) returns void language plpgsql set search_path = '' as $$
declare o public.orders; s public.settings; sup public.suppliers; v_day date; v_y int; v_fy text; v_n int;
begin
  select * into o from public.orders where id = p_order;
  select * into s from public.settings where id = 1;
  select * into sup from public.suppliers where id = o.supplier_id;
  v_day := (now() at time zone 'Asia/Kolkata')::date;
  v_y := extract(year from v_day)::int - case when extract(month from v_day) < 4 then 1 else 0 end;
  v_fy := v_y::text || '-' || lpad(((v_y + 1) % 100)::text, 2, '0');
  insert into public.invoice_counters as c (fy, last_no) values (v_fy, 1)
    on conflict (fy) do update set last_no = c.last_no + 1 returning last_no into v_n;
  insert into public.invoices (order_id, invoice_no, snapshot) values (p_order, 'ST/' || v_fy || '/' || lpad(v_n::text, greatest(4, length(v_n::text)), '0'),
    jsonb_build_object(
      'seller', jsonb_build_object('name', s.business_name, 'address', s.address_en, 'phone', s.phone, 'email', s.email, 'gstin', s.gstin),
      'supplier', jsonb_build_object('name', sup.name, 'phone', sup.phone, 'gstin', sup.gstin),
      'customer', jsonb_build_object('name', o.contact_name, 'phone', o.contact_phone, 'address', o.address,
          'landmark', o.landmark, 'pincode', o.pincode, 'gstin', o.buyer_gstin),
      'order_no', o.order_no, 'ordered_at', o.created_at, 'delivered_at', o.delivered_at,
      'items', (select jsonb_agg(jsonb_build_object('name', i.name_en, 'brand', i.brand, 'unit', i.unit, 'hsn', i.hsn,
          'gst_rate', i.gst_rate, 'qty', i.qty, 'price', i.sell_price, 'total', i.line_total) order by i.name_en)
          from public.order_items i where i.order_id = o.id),
      'items_total', o.items_total, 'delivery_fee', o.delivery_fee, 'discount', o.discount, 'offer', o.offer_code, 'total', o.total,
      'paid_online', (select coalesce(sum(amount),0) from public.payments where order_id = o.id and status = 'captured' and kind <> 'cash'),
      'paid_cash', (select coalesce(sum(amount),0) from public.payments where order_id = o.id and kind = 'cash')))
  on conflict (order_id) do nothing;
end $$;

create or replace function public.client_spending(p_customer uuid, p_from date, p_to date) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.day desc, x.order_no desc), '[]') from (
    select o.id, o.order_no, (o.delivered_at at time zone 'Asia/Kolkata')::date as day, s.name as supplier_name, s.name_hi as supplier_name_hi, o.address, o.pincode,
      w.id as site_id, w.label as site_label, o.delivery_fee, o.discount, o.offer_code, o.total,
      (select jsonb_agg(jsonb_build_object('name_en', i.name_en, 'name_hi', i.name_hi, 'unit', i.unit, 'qty', i.qty, 'rate', i.sell_price, 'amount', i.line_total) order by i.name_en) from public.order_items i where i.order_id = o.id) as items
    from public.orders o join public.suppliers s on s.id = o.supplier_id
    left join lateral (select c.id, c.label from public.client_sites c where c.customer_id = o.customer_id and (c.id = o.site_id or (o.site_id is null and c.address = o.address and c.pincode = o.pincode)) order by c.created_at limit 1) w on true
    where o.customer_id = p_customer and o.status = 'delivered'
      and (o.delivered_at at time zone 'Asia/Kolkata')::date <= p_to and (p_from is null or (o.delivered_at at time zone 'Asia/Kolkata')::date >= p_from)
    order by o.delivered_at desc limit 2000) x;
$$;

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant all on all tables    in schema public to service_role;
grant execute on all functions in schema public to service_role;
