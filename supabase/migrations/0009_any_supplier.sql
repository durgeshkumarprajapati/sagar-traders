-- When a supplier refuses or does not answer: the admin can give the order to any other supplier,
-- even one with no rate in the app, at rates agreed on the phone. The client's price never changes.

-- waiting_since: when the supplier who has the order now was asked.
create or replace view public.order_list with (security_invoker = true) as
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

-- p_rates: {"order item id": supplier rate in paise} for every item. p_delivery: what the supplier gets for delivery, in paise.
create function public.reassign_order_to(p_order uuid, p_admin uuid, p_supplier uuid, p_rates jsonb, p_delivery bigint) returns uuid
language plpgsql set search_path = '' as $$
declare o public.orders; v_new public.suppliers; v_old text; v_goods bigint;
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin' and is_active) then raise exception 'NOT_ALLOWED'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.status not in ('placed','accepted','rejected') or o.refunded > 0 then raise exception 'STATUS_CHANGED'; end if;
  select * into v_new from public.suppliers where id = p_supplier and is_active and id <> o.supplier_id;
  if not found then raise exception 'SUPPLIER_NOT_FREE'; end if;
  if p_delivery is null or p_delivery < 0 or exists (select 1 from public.order_items i where i.order_id = o.id
      and coalesce((p_rates->>i.id::text)::bigint, 0) not between 1 and 100000000) then raise exception 'RATE_REQUIRED'; end if;
  select name into v_old from public.suppliers where id = o.supplier_id;

  -- A supplier without a rate for a material gets a hidden one. Clients do not see it, and rates already there are not touched.
  insert into public.offers (supplier_id, material_id, supplier_rate, commission, is_active)
    select distinct on (was.material_id) p_supplier, was.material_id, (p_rates->>i.id::text)::bigint, greatest(i.sell_price - (p_rates->>i.id::text)::bigint, 0), false
    from public.order_items i join public.offers was on was.id = i.offer_id where i.order_id = o.id
  on conflict (supplier_id, material_id) do nothing;
  update public.order_items i set offer_id = n.id, supplier_rate = (p_rates->>i.id::text)::bigint, commission = i.sell_price - (p_rates->>i.id::text)::bigint,
      line_supplier = round(i.qty * (p_rates->>i.id::text)::bigint)
    from public.offers was, public.offers n
    where i.order_id = o.id and was.id = i.offer_id and n.supplier_id = p_supplier and n.material_id = was.material_id;
  select sum(line_supplier) into v_goods from public.order_items where order_id = o.id;
  update public.orders set supplier_id = p_supplier, supplier_total = v_goods, supplier_delivery_fee = p_delivery,
      commission_total = o.total - v_goods - p_delivery, status = 'placed', cancel_reason = '', code_attempts = 0 where id = o.id;
  insert into public.order_events (order_id, status, actor_role, actor_id, note) values (o.id, 'reassigned', 'admin', p_admin, v_old || ' → ' || v_new.name);
  return o.supplier_id;
end $$;

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant all on all tables    in schema public to service_role;
grant execute on all functions in schema public to service_role;
