-- Business rules that must be all-or-nothing live here. Errors are short codes that the app
-- turns into friendly English/Hindi messages.

create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger t before update on public.settings  for each row execute function public.touch_updated_at();
create trigger t before update on public.suppliers for each row execute function public.touch_updated_at();
create trigger t before update on public.materials for each row execute function public.touch_updated_at();
create trigger t before update on public.offers    for each row execute function public.touch_updated_at();

create function public.log_rate() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.supplier_rate <> old.supplier_rate or new.commission <> old.commission then
    insert into public.rate_history (offer_id, supplier_rate, commission) values (new.id, new.supplier_rate, new.commission);
  end if;
  return new;
end $$;
create trigger log_rate after insert or update on public.offers for each row execute function public.log_rate();

-- Returns true while the caller is within the limit.
create function public.hit_rate_limit(p_key text, p_max int, p_seconds int) returns boolean
language plpgsql set search_path = '' as $$
declare v int;
begin
  insert into public.rate_limits as r (key, hits, resets_at) values (p_key, 1, now() + make_interval(secs => p_seconds))
  on conflict (key) do update set
    hits = case when r.resets_at < now() then 1 else r.hits + 1 end,
    resets_at = case when r.resets_at < now() then excluded.resets_at else r.resets_at end
  returning hits into v;
  return v <= p_max;
end $$;

create function public.verify_otp(p_phone text, p_purpose text, p_hash text) returns boolean
language plpgsql set search_path = '' as $$
declare v public.otps;
begin
  update public.otps set attempts = attempts + 1 where phone = p_phone and purpose = p_purpose returning * into v;
  if v.phone is null or v.expires_at < now() or v.attempts > 5 or v.code_hash <> p_hash then return false; end if;
  delete from public.otps where phone = p_phone and purpose = p_purpose;
  return true;
end $$;

create function public.search_materials(p_query text, p_category text default null, p_limit int default 60)
returns table (id uuid, name_en text, name_hi text, brand text, unit text, image_url text, category_slug text,
               min_price bigint, max_price bigint, supplier_count int, updated_at timestamptz)
language sql stable set search_path = '' as $$
  with q as (select lower(trim(coalesce(p_query, ''))) as text),
  words as (select w from q, regexp_split_to_table(q.text, '\s+') w where w <> '')
  select m.id, m.name_en, m.name_hi, m.brand, m.unit, m.image_url, c.slug,
         min(o.sell_price), max(o.sell_price), count(o.id)::int, max(o.updated_at)
  from public.materials m
  cross join q
  join public.categories c on c.id = m.category_id
  join public.public_offers o on o.material_id = m.id and o.in_stock
  where m.is_active
    and (nullif(p_category, '') is null or c.slug = p_category)
    and (q.text = ''
      or not exists (select 1 from words where position(w in m.search_text) = 0)
      or extensions.word_similarity(q.text, m.search_text) >= 0.5)
  group by m.id, c.slug, c.sort, q.text
  order by (q.text <> '' and position(q.text in m.search_text) > 0) desc,
           case when q.text = '' then 0 else extensions.word_similarity(q.text, m.search_text) end desc,
           c.sort, m.name_en
  limit least(p_limit, 200);
$$;

-- p: supplier_id, items [{offer_id, qty}], payment_mode, pay_now, expected_total, delivery_type,
--    contact_name, contact_phone, address, landmark, pincode, note, buyer_gstin, idempotency_key
create function public.place_order(p_customer uuid, p jsonb) returns uuid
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
  if not ((p->>'pincode') = any (v_set.service_pincodes)) then raise exception 'OUT_OF_AREA'; end if;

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
       or (v_off.unit not in ('kg','tonne','quintal','cft','sqft','litre','metre') and v_item.qty <> trunc(v_item.qty)) then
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
      commission_total, delivery_fee, total, pay_now, contact_name, contact_phone, address, landmark, pincode,
      note, buyer_gstin, delivery_code, idempotency_key)
  values (p_customer, v_sup.id, p->>'payment_mode', p->>'delivery_type', v_total, v_supplier,
      v_total - v_supplier, v_fee, v_grand, v_pay, p->>'contact_name', p->>'contact_phone', p->>'address',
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

-- What the client should pay next for this order, and the Razorpay order to reuse if one is already open.
create function public.next_payment(p_order uuid, p_customer uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare o public.orders; v_pay public.payments; v_kind text; v_amount bigint;
begin
  select * into o from public.orders where id = p_order and customer_id = p_customer;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.status = 'pending_payment' then
    v_kind := case when o.payment_mode = 'full' then 'full' else 'advance' end; v_amount := o.pay_now;
  elsif o.status in ('placed','accepted','dispatched') and o.paid - o.refunded < o.total then
    v_kind := 'balance'; v_amount := o.total - (o.paid - o.refunded);
  else raise exception 'NOTHING_TO_PAY'; end if;
  if v_amount < 100 then raise exception 'NOTHING_TO_PAY'; end if;
  select * into v_pay from public.payments where order_id = o.id and status = 'created';
  return jsonb_build_object('kind', v_kind, 'amount', v_amount, 'order_no', o.order_no,
    'contact_name', o.contact_name, 'contact_phone', o.contact_phone, 'rzp_order_id', v_pay.rzp_order_id);
end $$;

-- Safe to call many times for the same payment (browser return + webhook + retries).
create function public.record_payment(p_rzp_order text, p_rzp_payment text, p_amount bigint, p_method text, p_fee bigint)
returns jsonb language plpgsql set search_path = '' as $$
declare v public.payments; o public.orders; v_newly boolean := false;
begin
  select * into v from public.payments where rzp_order_id = p_rzp_order for update;
  if not found then raise exception 'PAYMENT_NOT_FOUND'; end if;
  select * into o from public.orders where id = v.order_id for update;
  if v.status = 'captured' then
    if v.gateway_fee = 0 and coalesce(p_fee, 0) > 0 then update public.payments set gateway_fee = p_fee where id = v.id; end if;
    return jsonb_build_object('order_id', o.id, 'first_time', false, 'newly_placed', false);
  end if;
  if p_amount <> v.amount then raise exception 'AMOUNT_MISMATCH'; end if;

  update public.payments set status = 'captured', rzp_payment_id = p_rzp_payment, method = coalesce(p_method,''),
    gateway_fee = coalesce(p_fee, 0), captured_at = now() where id = v.id;
  if o.status = 'pending_payment' then
    v_newly := true;
    update public.orders set paid = paid + v.amount, status = 'placed', placed_at = now() where id = o.id;
    insert into public.order_events (order_id, status, actor_role, actor_id) values (o.id, 'placed', 'customer', o.customer_id);
  else
    -- balance payment, or money that arrived after a cancellation (refund_due picks that up by itself)
    update public.orders set paid = paid + v.amount where id = o.id;
  end if;
  return jsonb_build_object('order_id', o.id, 'first_time', true, 'newly_placed', v_newly);
end $$;

create function public.issue_invoice(p_order uuid) returns void language plpgsql set search_path = '' as $$
declare o public.orders; s public.settings; sup public.suppliers; v_day date; v_y int; v_fy text; v_n int;
begin
  select * into o from public.orders where id = p_order;
  select * into s from public.settings where id = 1;
  select * into sup from public.suppliers where id = o.supplier_id;
  v_day := (now() at time zone 'Asia/Kolkata')::date;
  v_y := extract(year from v_day)::int - case when extract(month from v_day) < 4 then 1 else 0 end;
  v_fy := lpad((v_y % 100)::text, 2, '0') || '-' || lpad(((v_y + 1) % 100)::text, 2, '0');
  insert into public.invoice_counters as c (fy, last_no) values (v_fy, 1)
    on conflict (fy) do update set last_no = c.last_no + 1 returning last_no into v_n;
  insert into public.invoices (order_id, invoice_no, snapshot) values (p_order, 'ST/' || v_fy || '/' || lpad(v_n::text, 5, '0'),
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

create function public.transition_order(p_order uuid, p_actor uuid, p_to text, p_note text default '',
                                        p_code text default null, p_cash_by text default null)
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
    when 'customer' then p_to = 'cancelled' and o.status in ('pending_payment','placed')
    when 'supplier' then (o.status, p_to) in (('placed','accepted'),('placed','rejected'),('accepted','dispatched'),('dispatched','delivered'))
    when 'admin' then (o.status, p_to) in (('placed','accepted'),('accepted','dispatched'),('dispatched','delivered'),
        ('pending_payment','cancelled'),('placed','cancelled'),('accepted','cancelled'),('dispatched','cancelled')) end;
  if not coalesce(v_ok, false) then raise exception 'STATUS_CHANGED'; end if;
  if p_to in ('rejected','cancelled') and a.role <> 'customer' and length(trim(coalesce(p_note,''))) < 3 then
    raise exception 'REASON_REQUIRED';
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

-- Reserves refunds for everything owed back on an order. Any earlier refund still pending is returned
-- too, so a retry re-sends the same Razorpay idempotency key and can never pay twice.
create function public.begin_refund(p_order uuid, p_admin uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare o public.orders; v record; v_left bigint; v_amt bigint;
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin' and is_active) then raise exception 'NOT_ALLOWED'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  v_left := o.refund_due;
  for v in select * from public.payments where order_id = o.id and status = 'captured' and kind <> 'cash'
           and amount > refunded order by captured_at desc for update loop
    exit when v_left <= 0;
    v_amt := least(v_left, v.amount - v.refunded);
    insert into public.refunds (payment_id, order_id, amount, created_by) values (v.id, o.id, v_amt, p_admin);
    update public.payments set refunded = refunded + v_amt where id = v.id;
    update public.orders set refunded = refunded + v_amt where id = o.id;
    v_left := v_left - v_amt;
  end loop;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'amount', r.amount, 'rzp_payment_id', p.rzp_payment_id))
    from public.refunds r join public.payments p on p.id = r.payment_id where r.order_id = o.id and r.status = 'pending' and r.rzp_refund_id is null), '[]'::jsonb);
end $$;

create function public.finish_refund(p_refund uuid, p_ok boolean, p_rzp_refund text) returns void
language plpgsql set search_path = '' as $$
declare r public.refunds;
begin
  select * into r from public.refunds where id = p_refund for update;
  if not found or r.status = 'failed' or (r.status = 'processed' and p_ok) then return; end if;
  update public.refunds set status = case when p_ok then 'processed' else 'failed' end,
    rzp_refund_id = coalesce(p_rzp_refund, rzp_refund_id), updated_at = now() where id = r.id;
  if not p_ok then
    update public.payments set refunded = refunded - r.amount where id = r.payment_id;
    update public.orders set refunded = refunded - r.amount where id = r.order_id;
  end if;
end $$;

-- Everything delivered up to the end of p_until (Indian time) and not yet settled, per supplier.
create function public.settlement_due(p_until date) returns table (
  supplier_id uuid, supplier_name text, upi_id text, bank_name text, bank_account text, bank_ifsc text,
  order_count int, goods_amount bigint, delivery_amount bigint, cash_with_supplier bigint, commission bigint, net_amount bigint, order_nos text)
language sql stable set search_path = '' as $$
  select s.id, s.name, s.upi_id, s.bank_name, s.bank_account, s.bank_ifsc, count(*)::int,
    sum(o.supplier_total)::bigint, sum(o.delivery_fee)::bigint, sum(o.cash_with_supplier)::bigint, sum(o.commission_total)::bigint,
    sum(o.supplier_total + o.delivery_fee - o.cash_with_supplier)::bigint, string_agg(o.order_no, ', ' order by o.delivered_at)
  from public.orders o join public.suppliers s on s.id = o.supplier_id
  where o.status = 'delivered' and o.settlement_id is null
    and (o.delivered_at at time zone 'Asia/Kolkata')::date <= p_until
  group by s.id order by s.name;
$$;

create function public.create_settlement(p_admin uuid, p_supplier uuid, p_until date, p_expected bigint,
                                         p_method text, p_reference text, p_note text) returns uuid
language plpgsql set search_path = '' as $$
declare v_ids uuid[]; v_id uuid; g bigint; d bigint; c bigint;
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin' and is_active) then raise exception 'NOT_ALLOWED'; end if;
  select array_agg(x.id), sum(x.supplier_total), sum(x.delivery_fee), sum(x.cash_with_supplier) into v_ids, g, d, c from (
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

create function public.add_review(p_order uuid, p_customer uuid, p_rating int, p_comment text) returns void
language plpgsql set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order and customer_id = p_customer;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.status <> 'delivered' then raise exception 'REVIEW_NOT_ALLOWED'; end if;
  insert into public.reviews (order_id, supplier_id, customer_id, rating, comment)
    values (o.id, o.supplier_id, p_customer, p_rating, coalesce(p_comment,''))
  on conflict (order_id) do update set rating = excluded.rating, comment = excluded.comment;
end $$;

create function public.admin_dashboard(p_day date) returns jsonb language sql stable set search_path = '' as $$
  with placed as (select * from public.orders where placed_at is not null and (placed_at at time zone 'Asia/Kolkata')::date = p_day),
  done as (select * from public.orders where status = 'delivered' and (delivered_at at time zone 'Asia/Kolkata')::date = p_day),
  pays as (select * from public.payments where status = 'captured' and (captured_at at time zone 'Asia/Kolkata')::date = p_day)
  select jsonb_build_object(
    'orders', (select count(*) from placed),
    'order_value', (select coalesce(sum(total),0) from placed where status not in ('cancelled','rejected')),
    'urgent_open', (select count(*) from public.orders where delivery_type = 'urgent' and status in ('placed','accepted','dispatched')),
    'waiting', (select count(*) from public.orders where status = 'placed'),
    'delivered', (select count(*) from done),
    'commission', (select coalesce(sum(commission_total),0) from done),
    'gateway_fee', (select coalesce(sum(p.gateway_fee),0) from public.payments p join done d on d.id = p.order_id where p.status = 'captured'),
    'received_online', (select coalesce(sum(amount),0) from pays where kind <> 'cash'),
    'received_cash', (select coalesce(sum(amount),0) from pays where kind = 'cash'),
    'to_settle', (select coalesce(sum(net_amount),0) from public.settlement_due(p_day)),
    'refund_due', (select count(*) from public.orders where refund_due > 0));
$$;

create function public.daily_cleanup() returns int language plpgsql set search_path = '' as $$
declare n int;
begin
  with gone as (update public.orders set status = 'cancelled', cancel_reason = 'Payment not completed'
      where status = 'pending_payment' and created_at < now() - interval '24 hours' returning id),
  ev as (insert into public.order_events (order_id, status, actor_role, note) select id, 'cancelled', 'system', 'Payment not completed' from gone returning 1)
  select count(*) into n from ev;
  delete from public.rate_limits where resets_at < now() - interval '1 day';
  delete from public.otps where expires_at < now() - interval '1 day';
  delete from public.notifications where created_at < now() - interval '90 days';
  return n;
end $$;
