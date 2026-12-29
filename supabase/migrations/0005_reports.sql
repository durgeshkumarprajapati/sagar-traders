-- Admin reports: commission by day, orders by supplier, and every payment received.
-- Commission counts on the day an order is delivered (Indian time), the same as the Today page.

create view public.payment_list with (security_invoker = true) as
  select p.id, p.kind, p.amount, p.method, p.rzp_payment_id, p.gateway_fee, p.refunded, p.collected_by, p.captured_at,
         o.id as order_id, o.order_no, o.status as order_status, o.contact_name, o.contact_phone,
         o.supplier_id, s.name as supplier_name, s.name_hi as supplier_name_hi
  from public.payments p
  join public.orders o on o.id = p.order_id
  join public.suppliers s on s.id = o.supplier_id
  where p.status = 'captured';

-- p_from null means from the beginning. p_supplier null means all suppliers.
create function public.admin_report(p_from date, p_to date, p_supplier uuid default null) returns jsonb
language sql stable set search_path = '' as $$
  with mine as (select * from public.orders where p_supplier is null or supplier_id = p_supplier),
  placed as (
    select supplier_id, (placed_at at time zone 'Asia/Kolkata')::date as day,
           case when status in ('cancelled','rejected') then 0 else total end as value
    from mine where placed_at is not null
      and (placed_at at time zone 'Asia/Kolkata')::date <= p_to and (p_from is null or (placed_at at time zone 'Asia/Kolkata')::date >= p_from)),
  done as (
    select o.supplier_id, (o.delivered_at at time zone 'Asia/Kolkata')::date as day, o.commission_total as commission,
           (select coalesce(sum(p.gateway_fee), 0) from public.payments p where p.order_id = o.id and p.status = 'captured') as fee
    from mine o where o.status = 'delivered'
      and (o.delivered_at at time zone 'Asia/Kolkata')::date <= p_to and (p_from is null or (o.delivered_at at time zone 'Asia/Kolkata')::date >= p_from)),
  -- A refusal belongs to the supplier who refused, even after the order moves to someone else.
  refused as (
    select a.supplier_id from public.order_events e join public.profiles a on a.id = e.actor_id
    where e.status = 'rejected' and a.role = 'supplier' and (p_supplier is null or a.supplier_id = p_supplier)
      and (e.created_at at time zone 'Asia/Kolkata')::date <= p_to and (p_from is null or (e.created_at at time zone 'Asia/Kolkata')::date >= p_from)),
  pays as (
    select p.* from public.payments p join mine o on o.id = p.order_id where p.status = 'captured'
      and (p.captured_at at time zone 'Asia/Kolkata')::date <= p_to and (p_from is null or (p.captured_at at time zone 'Asia/Kolkata')::date >= p_from)),
  sets as (
    select * from public.settlements where (p_supplier is null or supplier_id = p_supplier)
      and (created_at at time zone 'Asia/Kolkata')::date <= p_to and (p_from is null or (created_at at time zone 'Asia/Kolkata')::date >= p_from)),
  days as (
    select coalesce(a.day, b.day) as day, coalesce(a.orders, 0) as orders, coalesce(a.value, 0) as value,
           coalesce(b.delivered, 0) as delivered, coalesce(b.commission, 0) as commission, coalesce(b.fee, 0) as fee
    from (select day, count(*) as orders, sum(value) as value from placed group by day) a
    full join (select day, count(*) as delivered, sum(commission) as commission, sum(fee) as fee from done group by day) b on b.day = a.day),
  sups as (
    select s.id, s.name, s.name_hi,
      (select count(*) from placed x where x.supplier_id = s.id) as orders,
      (select coalesce(sum(value), 0) from placed x where x.supplier_id = s.id) as value,
      (select count(*) from done x where x.supplier_id = s.id) as delivered,
      (select count(*) from refused x where x.supplier_id = s.id) as refused,
      (select coalesce(sum(commission), 0) from done x where x.supplier_id = s.id) as commission,
      (select coalesce(sum(fee), 0) from done x where x.supplier_id = s.id) as fee
    from public.suppliers s where p_supplier is null or s.id = p_supplier)
  select jsonb_build_object(
    'orders', (select count(*) from placed), 'value', (select coalesce(sum(value), 0) from placed),
    'delivered', (select count(*) from done), 'refused', (select count(*) from refused),
    'commission', (select coalesce(sum(commission), 0) from done), 'fee', (select coalesce(sum(fee), 0) from done),
    'online', (select coalesce(sum(amount), 0) from pays where kind <> 'cash'), 'cash', (select coalesce(sum(amount), 0) from pays where kind = 'cash'),
    'refunded', (select coalesce(sum(refunded), 0) from pays), 'pay_fee', (select coalesce(sum(gateway_fee), 0) from pays),
    'settled', (select coalesce(sum(net_amount), 0) from sets), 'settlements', (select count(*) from sets),
    'by_day', (select coalesce(jsonb_agg(to_jsonb(d) order by d.day desc), '[]') from days d),
    'by_supplier', (select coalesce(jsonb_agg(to_jsonb(s) order by s.orders desc, s.name), '[]') from sups s));
$$;

revoke all on public.payment_list from anon, authenticated;
revoke all on function public.admin_report(date, date, uuid) from public, anon, authenticated;
grant select on public.payment_list to service_role;
grant execute on function public.admin_report(date, date, uuid) to service_role;
