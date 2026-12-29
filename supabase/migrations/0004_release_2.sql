-- Second release: PIN code areas, reassigning a refused order, driver details, delivery photos,
-- sign-in by code or email, "brass", saved invoice PDFs, and the shop's business details.
-- Safe to run on a project that already has 0001 to 0003.

-- PIN codes with area names, each switched on or off -------------------------------------------
create table public.service_pincodes (
  pincode text primary key check (pincode ~ '^[1-9][0-9]{5}$'),
  area_name text not null default '',
  area_name_hi text not null default '',
  is_active boolean not null default true
);
insert into public.service_pincodes (pincode)
  select unnest(service_pincodes) from public.settings
  union select (492000 + n)::text from generate_series(1, 15) n;
update public.service_pincodes p set area_name = v.en, area_name_hi = v.hi from (values
  ('492004','Shankar Nagar','शंकर नगर'),('492005','Ama Seoni','आमा सिवनी'),('492014','Ama Seoni','आमा सिवनी'),('492015','Deopuri, Mana Camp','देवपुरी, माना कैंप')
) v(pin,en,hi) where p.pincode = v.pin;
alter table public.settings drop column service_pincodes;
alter table public.settings add column map_pin text not null default '' check (map_pin ~ '^$|^-?[0-9.]+,-?[0-9.]+$');

-- Orders ----------------------------------------------------------------------------------------
drop view public.order_list;
alter table public.orders add column supplier_delivery_fee bigint;
update public.orders set supplier_delivery_fee = delivery_fee;
alter table public.orders alter column supplier_delivery_fee set not null,
  add column vehicle_no text not null default '',
  add column driver_name text not null default '',
  add column driver_phone text not null default '';
-- After reassigning, the client's price stays fixed while the supplier's cost changes, so our margin
-- absorbs the difference and can go below zero. The admin sees and confirms that first.
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'public.orders'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%commission_total%' loop execute format('alter table public.orders drop constraint %I', c); end loop;
end $$;
alter table public.orders add constraint money_adds_up check (total = supplier_total + supplier_delivery_fee + commission_total);

create view public.order_list with (security_invoker = true) as
  select o.*, s.name as supplier_name, s.name_hi as supplier_name_hi, s.phone as supplier_phone,
         p.full_name as customer_name, p.phone as customer_phone, p.locale as customer_locale,
         i.invoice_no, i.token as invoice_token, i.customer_sent_at, i.supplier_sent_at, i.send_error,
         (select string_agg(x.name_en, ', ') from public.order_items x where x.order_id = o.id) as items_en,
         (select string_agg(coalesce(nullif(x.name_hi,''), x.name_en), ', ') from public.order_items x where x.order_id = o.id) as items_hi
         , exists (select 1 from public.reviews r where r.order_id = o.id) as reviewed
  from public.orders o
  join public.suppliers s on s.id = o.supplier_id
  join public.profiles p on p.id = o.customer_id
  left join public.invoices i on i.order_id = o.id;

create table public.order_proofs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  kind text not null check (kind in ('photo','slip')),
  path text not null unique,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index on public.order_proofs (order_id);

alter table public.invoices add column pdf_path text not null default '';
alter table public.profiles add column email text unique check (email = lower(email) and email like '%_@_%');
alter table public.otps drop constraint otps_purpose_check, add constraint otps_purpose_check check (purpose in ('signup','reset','login'));
alter table public.materials drop constraint materials_unit_check, add constraint materials_unit_check
  check (unit in ('bag','piece','kg','tonne','quintal','cft','brass','sqft','litre','bucket','truck','bundle','metre'));

-- Updated rules ---------------------------------------------------------------------------------
create or replace function public.place_order(p_customer uuid, p jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_set public.settings; v_sup public.suppliers; v_item record; v_off record;
  v_order uuid; v_total bigint := 0; v_supplier bigint := 0; v_line bigint; v_line_sup bigint;
  v_fee bigint; v_grand bigint; v_pay bigint; v_min bigint; v_lines jsonb := '[]';
begin
  select id into v_order from public.orders
    where customer_id = p_customer and idempotency_key = (p->>'idempotency_key')::uuid;
  if found then return v_order; end if;

  select * into v_set from public.settings where id = 1;
  if not v_set.orders_open then raise exception 'ORDERS_CLOSED'; end if;
  if not exists (select 1 from public.service_pincodes where pincode = p->>'pincode' and is_active) then raise exception 'OUT_OF_AREA'; end if;

  select * into v_sup from public.suppliers where id = (p->>'supplier_id')::uuid and is_active;
  if not found then raise exception 'SUPPLIER_UNAVAILABLE'; end if;
  if p->>'delivery_type' = 'urgent' and not v_sup.offers_urgent then raise exception 'URGENT_UNAVAILABLE'; end if;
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
      note, buyer_gstin, delivery_code, idempotency_key)
  values (p_customer, v_sup.id, p->>'payment_mode', p->>'delivery_type', v_total, v_supplier,
      v_total - v_supplier, v_fee, v_fee, v_grand, v_pay, p->>'contact_name', p->>'contact_phone', p->>'address',
      coalesce(p->>'landmark',''), p->>'pincode', coalesce(p->>'note',''), coalesce(p->>'buyer_gstin',''),
      lpad((('x' || substr(replace(gen_random_uuid()::text,'-',''),1,7))::bit(28)::int % 10000)::text, 4, '0'),
      (p->>'idempotency_key')::uuid)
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

drop function public.transition_order(uuid, uuid, text, text, text, text);
create function public.transition_order(p_order uuid, p_actor uuid, p_to text, p_note text default '',
                                        p_code text default null, p_cash_by text default null,
                                        p_vehicle text default null, p_driver text default null, p_driver_phone text default null)
returns jsonb language plpgsql set search_path = '' as $$
declare o public.orders; a public.profiles; v_ok boolean; v_due bigint; v_by text;
begin
  select * into a from public.profiles where id = p_actor and is_active;
  if not found then raise exception 'NOT_ALLOWED'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found
     or (a.role = 'customer' and o.customer_id <> a.id)
     or (a.role = 'supplier' and (o.supplier_id <> a.supplier_id or o.status = 'pending_payment')) then
    raise exception 'ORDER_NOT_FOUND';
  end if;

  v_ok := case a.role
    when 'customer' then p_to = 'cancelled' and o.status in ('pending_payment','placed','rejected')
    when 'supplier' then (o.status, p_to) in (('placed','accepted'),('placed','rejected'),('accepted','dispatched'),('dispatched','delivered'))
    when 'admin' then (o.status, p_to) in (('placed','accepted'),('accepted','dispatched'),('dispatched','delivered'),
        ('pending_payment','cancelled'),('placed','cancelled'),('accepted','cancelled'),('dispatched','cancelled'),('rejected','cancelled')) end;
  if not coalesce(v_ok, false) then raise exception 'STATUS_CHANGED'; end if;
  if p_to in ('rejected','cancelled') and a.role <> 'customer' and length(trim(coalesce(p_note,''))) < 3 then
    raise exception 'REASON_REQUIRED';
  end if;

  if p_to = 'dispatched' then
    if length(trim(coalesce(p_vehicle,''))) < 4 or coalesce(p_driver_phone,'') !~ '^[6-9][0-9]{9}$' then raise exception 'DRIVER_REQUIRED'; end if;
    update public.orders set vehicle_no = upper(trim(p_vehicle)), driver_name = trim(coalesce(p_driver,'')), driver_phone = p_driver_phone where id = o.id;
  end if;

  if p_to = 'delivered' then
    if a.role = 'supplier' then
      if o.code_attempts >= 5 then raise exception 'CODE_LOCKED'; end if;
      if coalesce(p_code,'') <> o.delivery_code then
        update public.orders set code_attempts = code_attempts + 1 where id = o.id;
        return jsonb_build_object('error', 'WRONG_CODE');   -- returned, not raised, so the attempt is counted
      end if;
    end if;
    v_due := greatest(o.total - (o.paid - o.refunded), 0);
    if v_due > 0 then
      v_by := case when a.role = 'supplier' then 'supplier' else p_cash_by end;
      if v_by is null or v_by not in ('supplier','admin') then raise exception 'CASH_HOLDER_REQUIRED'; end if;
      insert into public.payments (order_id, kind, status, amount, method, collected_by, captured_at)
        values (o.id, 'cash', 'captured', v_due, 'cash', v_by, now());
      update public.orders set paid = paid + v_due,
        cash_with_supplier = case when v_by = 'supplier' then v_due else 0 end where id = o.id;
    end if;
    update public.orders set delivered_at = now() where id = o.id;
  end if;

  update public.orders set status = p_to,
    cancel_reason = case when p_to in ('rejected','cancelled') then coalesce(p_note,'') else cancel_reason end where id = o.id;
  insert into public.order_events (order_id, status, actor_role, actor_id, note) values (o.id, p_to, a.role, a.id, coalesce(p_note,''));
  if p_to = 'delivered' then perform public.issue_invoice(o.id); end if;
  return jsonb_build_object('order_id', o.id);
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
      'items_total', o.items_total, 'delivery_fee', o.delivery_fee, 'total', o.total,
      'paid_online', (select coalesce(sum(amount),0) from public.payments where order_id = o.id and status = 'captured' and kind <> 'cash'),
      'paid_cash', (select coalesce(sum(amount),0) from public.payments where order_id = o.id and kind = 'cash')))
  on conflict (order_id) do nothing;
end $$;

create or replace function public.settlement_due(p_until date) returns table (
  supplier_id uuid, supplier_name text, upi_id text, bank_name text, bank_account text, bank_ifsc text,
  order_count int, goods_amount bigint, delivery_amount bigint, cash_with_supplier bigint, commission bigint, net_amount bigint, order_nos text)
language sql stable set search_path = '' as $$
  select s.id, s.name, s.upi_id, s.bank_name, s.bank_account, s.bank_ifsc, count(*)::int,
    sum(o.supplier_total)::bigint, sum(o.supplier_delivery_fee)::bigint, sum(o.cash_with_supplier)::bigint, sum(o.commission_total)::bigint,
    sum(o.supplier_total + o.supplier_delivery_fee - o.cash_with_supplier)::bigint, string_agg(o.order_no, ', ' order by o.delivered_at)
  from public.orders o join public.suppliers s on s.id = o.supplier_id
  where o.status = 'delivered' and o.settlement_id is null
    and (o.delivered_at at time zone 'Asia/Kolkata')::date <= p_until
  group by s.id order by s.name;
$$;

create or replace function public.create_settlement(p_admin uuid, p_supplier uuid, p_until date, p_expected bigint,
                                         p_method text, p_reference text, p_note text) returns uuid
language plpgsql set search_path = '' as $$
declare v_ids uuid[]; v_id uuid; g bigint; d bigint; c bigint;
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin' and is_active) then raise exception 'NOT_ALLOWED'; end if;
  select array_agg(x.id), sum(x.supplier_total), sum(x.supplier_delivery_fee), sum(x.cash_with_supplier) into v_ids, g, d, c from (
    select * from public.orders o where o.supplier_id = p_supplier and o.status = 'delivered' and o.settlement_id is null
      and (o.delivered_at at time zone 'Asia/Kolkata')::date <= p_until for update) x;
  if v_ids is null then raise exception 'NOTHING_TO_SETTLE'; end if;
  if g + d - c <> p_expected then raise exception 'SETTLEMENT_CHANGED'; end if;
  insert into public.settlements (supplier_id, settled_until, order_count, goods_amount, delivery_amount, cash_with_supplier,
      net_amount, method, reference, note, created_by)
    values (p_supplier, p_until, array_length(v_ids,1), g, d, c, g + d - c, p_method, coalesce(p_reference,''), coalesce(p_note,''), p_admin)
    returning id into v_id;
  update public.orders set settlement_id = v_id where id = any (v_ids);
  return v_id;
end $$;

-- Other suppliers who can supply everything in an order, with what they would be paid and what we would keep.
create function public.reassign_options(p_order uuid) returns table (
  supplier_id uuid, supplier_name text, supplier_phone text, goods bigint, delivery bigint, payout bigint, margin bigint)
language sql stable set search_path = '' as $$
  select s.id, s.name, s.phone, sum(round(i.qty * n.supplier_rate))::bigint, d.fee,
    (sum(round(i.qty * n.supplier_rate)) + d.fee)::bigint, (o.total - sum(round(i.qty * n.supplier_rate)) - d.fee)::bigint
  from public.orders o
  join public.order_items i on i.order_id = o.id
  join public.offers was on was.id = i.offer_id
  join public.suppliers s on s.id <> o.supplier_id and s.is_active and (o.delivery_type = 'normal' or s.offers_urgent)
  cross join lateral (select s.delivery_fee + case when o.delivery_type = 'urgent' then s.urgent_fee else 0 end as fee) d
  left join public.offers n on n.supplier_id = s.id and n.material_id = was.material_id and n.is_active and n.in_stock
  where o.id = p_order
  group by o.id, s.id, d.fee
  having count(n.id) = count(*)
  order by 7 desc, s.name;
$$;

create function public.reassign_order(p_order uuid, p_admin uuid, p_supplier uuid, p_expected_payout bigint) returns uuid
language plpgsql set search_path = '' as $$
declare o public.orders; x record; v_old text;
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin' and is_active) then raise exception 'NOT_ALLOWED'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.status not in ('placed','accepted','rejected') or o.refunded > 0 then raise exception 'STATUS_CHANGED'; end if;
  perform 1 from public.offers where supplier_id = p_supplier for share;
  select * into x from public.reassign_options(p_order) r where r.supplier_id = p_supplier;
  if not found then raise exception 'ITEM_UNAVAILABLE'; end if;
  if x.payout <> p_expected_payout then raise exception 'REASSIGN_CHANGED'; end if;
  select name into v_old from public.suppliers where id = o.supplier_id;

  update public.order_items i set offer_id = n.id, supplier_rate = n.supplier_rate, commission = i.sell_price - n.supplier_rate,
      line_supplier = round(i.qty * n.supplier_rate)
    from public.offers was, public.offers n
    where i.order_id = o.id and was.id = i.offer_id and n.supplier_id = p_supplier and n.material_id = was.material_id;
  update public.orders set supplier_id = p_supplier, supplier_total = x.goods, supplier_delivery_fee = x.delivery, commission_total = x.margin,
      status = 'placed', cancel_reason = '', code_attempts = 0 where id = o.id;
  insert into public.order_events (order_id, status, actor_role, actor_id, note) values (o.id, 'reassigned', 'admin', p_admin, v_old || ' → ' || x.supplier_name);
  return o.supplier_id;
end $$;

-- Business details from the shop. The GSTIN is left empty on purpose: see README. ----------------
update public.settings set
  email = 'sagar-traders@gmail.com',
  address_en = 'Near Rajwada City, Daldal Seoni, Raipur, Chhattisgarh', address_hi = 'राजवाड़ा सिटी के पास, दलदल सिवनी, रायपुर, छत्तीसगढ़',
  hours_en = 'Monday to Saturday, 8:00 AM to 7:00 PM. Sunday closed.', hours_hi = 'सोमवार से शनिवार, सुबह 8:00 से शाम 7:00। रविवार बंद।',
  map_url = 'https://maps.app.goo.gl/i77T65msTPWMsdih6', map_pin = '21.2890703,81.6785583'
where id = 1 and address_en = '';

-- Same lock as 0003, for everything new --------------------------------------------------------
alter table public.service_pincodes enable row level security;
alter table public.order_proofs enable row level security;
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant all on all tables    in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Private storage: only the server can read these, after checking who is asking.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
      ('invoices', 'invoices', false, 5242880, array['application/pdf']),
      ('proofs', 'proofs', false, 3145728, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do nothing;
  end if;
end $$;
