-- Photos from suppliers for any product, new or already listed. The admin decides which photo clients see.
-- The picture files are in Supabase Storage. The database keeps only their web addresses.

create or replace view public.offer_request_list with (security_invoker = true) as
  select r.id, r.supplier_id, r.material_id, r.supplier_rate, r.min_qty, r.old_rate, r.note, r.status, r.reason, r.created_at, r.decided_at,
         coalesce(m.name_en, r.name_en) as name_en, coalesce(m.name_hi, r.name_hi) as name_hi, coalesce(m.brand, r.brand) as brand,
         coalesce(m.unit, r.unit) as unit, coalesce(nullif(m.image_url, ''), r.image_url) as image_url,
         coalesce(m.category_id, r.category_id) as category_id, c.slug as category_slug,
         s.name as supplier_name, s.name_hi as supplier_name_hi, s.phone as supplier_phone, o.commission as current_commission,
         r.image_url as sent_image_url
  from public.offer_requests r
  join public.suppliers s on s.id = r.supplier_id
  left join public.materials m on m.id = r.material_id
  left join public.categories c on c.id = coalesce(m.category_id, r.category_id)
  left join public.offers o on o.supplier_id = r.supplier_id and o.material_id = r.material_id;

create or replace view public.admin_offers with (security_invoker = true) as
  select o.*, m.name_en, m.name_hi, m.brand, m.unit, s.name as supplier_name, m.image_url, c.slug as category_slug
  from public.offers o
  join public.materials m on m.id = o.material_id
  join public.categories c on c.id = m.category_id
  join public.suppliers s on s.id = o.supplier_id;

-- p may now carry image_url for a listed product too. A photo alone, with the same rate, is a valid request.
create or replace function public.submit_offer_request(p_user uuid, p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare a public.profiles; v_mat public.materials; v_offer public.offers; v_id uuid; v_unit text; v_min numeric := (p->>'min_qty')::numeric;
begin
  select * into a from public.profiles where id = p_user and is_active and role = 'supplier';
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if (select count(*) from public.offer_requests where supplier_id = a.supplier_id and status = 'pending') >= 100 then raise exception 'TOO_MANY_REQUESTS'; end if;
  if nullif(p->>'material_id', '') is not null then
    select * into v_mat from public.materials where id = (p->>'material_id')::uuid and is_active;
    if not found then raise exception 'ITEM_UNAVAILABLE'; end if;
    select * into v_offer from public.offers where supplier_id = a.supplier_id and material_id = v_mat.id;
    if v_offer.is_active and v_offer.supplier_rate = (p->>'supplier_rate')::bigint and v_offer.min_qty = v_min and coalesce(p->>'image_url', '') = '' then raise exception 'NO_CHANGE'; end if;
  end if;
  v_unit := coalesce(v_mat.unit, p->>'unit');
  if v_unit not in ('kg','tonne','quintal','cft','brass','sqft','litre','metre') and v_min <> trunc(v_min) then raise exception 'BAD_QUANTITY'; end if;
  insert into public.offer_requests (supplier_id, material_id, category_id, name_en, name_hi, brand, unit, image_url, supplier_rate, min_qty, old_rate, note, created_by)
  values (a.supplier_id, v_mat.id, case when v_mat.id is null then (p->>'category_id')::uuid end,
    case when v_mat.id is null then trim(p->>'name_en') else '' end, case when v_mat.id is null then coalesce(trim(p->>'name_hi'), '') else '' end,
    case when v_mat.id is null then coalesce(trim(p->>'brand'), '') else '' end, case when v_mat.id is null then p->>'unit' else '' end,
    coalesce(p->>'image_url', ''),
    (p->>'supplier_rate')::bigint, v_min, case when v_offer.is_active then v_offer.supplier_rate end, coalesce(p->>'note', ''), a.id)
  returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'REQUEST_PENDING';
end $$;

-- p may also carry image_url (the admin's own photo, which wins) and use_photo (false leaves out the supplier's photo).
create or replace function public.approve_offer_request(p_admin uuid, p_request uuid, p_commission bigint, p jsonb default '{}') returns void
language plpgsql set search_path = '' as $$
declare r public.offer_requests; v_mat public.materials; v_photo text;
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin' and is_active) then raise exception 'NOT_ALLOWED'; end if;
  if p_commission is null or p_commission < 0 then raise exception 'COMMISSION_REQUIRED'; end if;
  select * into r from public.offer_requests where id = p_request for update;
  if not found or r.status <> 'pending' then raise exception 'REQUEST_DONE'; end if;

  v_photo := coalesce(nullif(p->>'image_url', ''), case when coalesce((p->>'use_photo')::boolean, true) then r.image_url end, '');

  if r.material_id is null and nullif(p->>'use_material_id', '') is null then
    insert into public.materials (category_id, name_en, name_hi, brand, unit, keywords, hsn, gst_rate, image_url)
    values ((p->>'category_id')::uuid, trim(p->>'name_en'), coalesce(trim(p->>'name_hi'), ''), coalesce(trim(p->>'brand'), ''), r.unit,
      coalesce(p->>'keywords', ''), coalesce(p->>'hsn', ''), (p->>'gst_rate')::numeric, v_photo) returning * into v_mat;
  else
    select * into v_mat from public.materials where id = coalesce(r.material_id, (p->>'use_material_id')::uuid) and is_active;
    if not found then raise exception 'ITEM_UNAVAILABLE'; end if;
    -- a rate per bag means nothing for a material sold by the kg
    if r.material_id is null and v_mat.unit <> r.unit then raise exception 'UNIT_MISMATCH'; end if;
    if v_photo <> '' then update public.materials set image_url = v_photo where id = v_mat.id; end if;
  end if;

  insert into public.offers as offers (supplier_id, material_id, supplier_rate, commission, min_qty) values (r.supplier_id, v_mat.id, r.supplier_rate, p_commission, r.min_qty)
  on conflict (supplier_id, material_id) do update set
    -- sent with the rate unchanged (only a photo, say): keep today's rate and stock, which the admin may have changed since
    supplier_rate = case when r.old_rate = r.supplier_rate then offers.supplier_rate else excluded.supplier_rate end,
    in_stock = case when r.old_rate = r.supplier_rate then offers.in_stock else true end, commission = excluded.commission,
    min_qty = excluded.min_qty, is_active = true;
  -- if the same supplier also had an open request for the material this was matched to, that one stays open for its own decision
  update public.offer_requests set status = 'approved', decided_by = p_admin, decided_at = now() where id = r.id;
end $$;

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant all on all tables    in schema public to service_role;
grant execute on all functions in schema public to service_role;
