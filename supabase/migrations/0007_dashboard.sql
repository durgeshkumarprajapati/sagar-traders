-- Numbers for the admin dashboard, and the shop's phone number.
-- p_from null means from the beginning. p_supplier null means all suppliers. Days are Indian days.
create function public.admin_analytics(p_from date, p_to date, p_supplier uuid default null) returns jsonb
language sql stable set search_path = '' as $$
  with o as (
    select *, status not in ('cancelled','rejected') as counts from public.orders
    where placed_at is not null and (p_supplier is null or supplier_id = p_supplier)
      and (placed_at at time zone 'Asia/Kolkata')::date <= p_to and (p_from is null or (placed_at at time zone 'Asia/Kolkata')::date >= p_from)),
  people as (
    select c.customer_id, (select min(f.placed_at) from public.orders f where f.customer_id = c.customer_id and f.placed_at is not null) as first_order
    from (select distinct customer_id from o) c),
  accepted as (select o.placed_at, max(e.created_at) as at from o join public.order_events e on e.order_id = o.id and e.status = 'accepted' group by o.id, o.placed_at)
  select jsonb_build_object(
    'first_day', (select min((placed_at at time zone 'Asia/Kolkata')::date) from public.orders where placed_at is not null and (p_supplier is null or supplier_id = p_supplier)),
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) as n from o group by status) x),
    'materials', (select coalesce(jsonb_agg(to_jsonb(x) order by x.value desc), '[]') from (
        select max(i.name_en) as name_en, max(i.name_hi) as name_hi, i.unit, sum(i.qty) as qty, sum(i.line_total) as value, count(distinct i.order_id) as orders
        from public.order_items i join o on o.id = i.order_id and o.counts join public.offers f on f.id = i.offer_id
        group by f.material_id, i.unit order by 5 desc limit 8) x),
    'areas', (select coalesce(jsonb_agg(to_jsonb(x) order by x.orders desc, x.value desc), '[]') from (
        select o.pincode, max(p.area_name) as area_name, max(p.area_name_hi) as area_name_hi, count(*) as orders, sum(o.total) as value
        from o left join public.service_pincodes p on p.pincode = o.pincode where o.counts group by o.pincode order by 4 desc, 5 desc limit 8) x),
    'modes', (select coalesce(jsonb_object_agg(payment_mode, n), '{}') from (select payment_mode, count(*) as n from o where counts group by 1) x),
    'speeds', (select coalesce(jsonb_object_agg(delivery_type, n), '{}') from (select delivery_type, count(*) as n from o where counts group by 1) x),
    'clients', (select count(*) from people),
    'new_clients', (select count(*) from people where p_from is null or (first_order at time zone 'Asia/Kolkata')::date >= p_from),
    'rating', (select round(avg(r.rating), 1) from public.reviews r join o on o.id = r.order_id where not r.is_hidden),
    'ratings', (select count(*) from public.reviews r join o on o.id = r.order_id where not r.is_hidden),
    'accept_minutes', (select round((percentile_cont(0.5) within group (order by extract(epoch from at - placed_at)) / 60)::numeric) from accepted),
    'deliver_minutes', (select round((percentile_cont(0.5) within group (order by extract(epoch from delivered_at - placed_at)) / 60)::numeric) from o where status = 'delivered'));
$$;
revoke all on function public.admin_analytics(date, date, uuid) from public, anon, authenticated;
grant execute on function public.admin_analytics(date, date, uuid) to service_role;

update public.settings set phone = '7223925976' where id = 1;
