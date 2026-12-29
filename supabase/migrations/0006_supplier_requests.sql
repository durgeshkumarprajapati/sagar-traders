-- Suppliers can ask to add a product or change a rate. Nothing reaches clients until the admin approves it
-- and sets the commission. Until then the old rate, if there is one, stays live.

create table public.offer_requests (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id),
  material_id uuid references public.materials(id),      -- empty when the product is not in our list yet
  category_id uuid references public.categories(id),
  name_en text not null default '',
  name_hi text not null default '',
  brand text not null default '',
  unit text not null default '',
  image_url text not null default '',
  supplier_rate bigint not null check (supplier_rate > 0 and supplier_rate <= 100000000),
  min_qty numeric(12,2) not null check (min_qty > 0),
  old_rate bigint,                                       -- the live rate when this was sent, for a rate change
  note text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
  reason text not null default '',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  check (material_id is not null or (category_id is not null and length(trim(name_en)) > 1 and unit <> ''))
);
create index on public.offer_requests (status, created_at);
create index on public.offer_requests (supplier_id, created_at desc);
create unique index one_open_request_per_material on public.offer_requests (supplier_id, material_id) where status = 'pending' and material_id is not null;

create view public.offer_request_list with (security_invoker = true) as
  select r.id, r.supplier_id, r.material_id, r.supplier_rate, r.min_qty, r.old_rate, r.note, r.status, r.reason, r.created_at, r.decided_at,
         coalesce(m.name_en, r.name_en) as name_en, coalesce(m.name_hi, r.name_hi) as name_hi, coalesce(m.brand, r.brand) as brand,
         coalesce(m.unit, r.unit) as unit, coalesce(nullif(m.image_url, ''), r.image_url) as image_url,
         coalesce(m.category_id, r.category_id) as category_id, c.slug as category_slug,
         s.name as supplier_name, s.name_hi as supplier_name_hi, s.phone as supplier_phone, o.commission as current_commission
  from public.offer_requests r
  join public.suppliers s on s.id = r.supplier_id
  left join public.materials m on m.id = r.material_id
  left join public.categories c on c.id = coalesce(m.category_id, r.category_id)
  left join public.offers o on o.supplier_id = r.supplier_id and o.material_id = r.material_id;

-- p: material_id, or category_id + name_en + name_hi + brand + unit + image_url; then supplier_rate, min_qty, note
create function public.submit_offer_request(p_user uuid, p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare a public.profiles; v_mat public.materials; v_offer public.offers; v_id uuid; v_unit text; v_min numeric := (p->>'min_qty')::numeric;
begin
  select * into a from public.profiles where id = p_user and is_active and role = 'supplier';
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if (select count(*) from public.offer_requests where supplier_id = a.supplier_id and status = 'pending') >= 100 then raise exception 'TOO_MANY_REQUESTS'; end if;
  if nullif(p->>'material_id', '') is not null then
    select * into v_mat from public.materials where id = (p->>'material_id')::uuid and is_active;
    if not found then raise exception 'ITEM_UNAVAILABLE'; end if;
    select * into v_offer from public.offers where supplier_id = a.supplier_id and material_id = v_mat.id;
    if v_offer.is_active and v_offer.supplier_rate = (p->>'supplier_rate')::bigint and v_offer.min_qty = v_min then raise exception 'NO_CHANGE'; end if;
  end if;
  v_unit := coalesce(v_mat.unit, p->>'unit');
  if v_unit not in ('kg','tonne','quintal','cft','brass','sqft','litre','metre') and v_min <> trunc(v_min) then raise exception 'BAD_QUANTITY'; end if;
  insert into public.offer_requests (supplier_id, material_id, category_id, name_en, name_hi, brand, unit, image_url, supplier_rate, min_qty, old_rate, note, created_by)
  values (a.supplier_id, v_mat.id, case when v_mat.id is null then (p->>'category_id')::uuid end,
    case when v_mat.id is null then trim(p->>'name_en') else '' end, case when v_mat.id is null then coalesce(trim(p->>'name_hi'), '') else '' end,
    case when v_mat.id is null then coalesce(trim(p->>'brand'), '') else '' end, case when v_mat.id is null then p->>'unit' else '' end,
    case when v_mat.id is null then coalesce(p->>'image_url', '') else '' end,
    (p->>'supplier_rate')::bigint, v_min, case when v_offer.is_active then v_offer.supplier_rate end, coalesce(p->>'note', ''), a.id)
  returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'REQUEST_PENDING';
end $$;

create function public.withdraw_offer_request(p_user uuid, p_request uuid) returns void language plpgsql set search_path = '' as $$
begin
  update public.offer_requests r set status = 'withdrawn', decided_at = now() from public.profiles a
    where a.id = p_user and a.is_active and a.role = 'supplier' and r.id = p_request and r.supplier_id = a.supplier_id and r.status = 'pending';
  if not found then raise exception 'REQUEST_DONE'; end if;
end $$;

-- p for a new product: use_material_id (it is already in our list), or the final name_en, name_hi, brand, category_id, hsn, gst_rate, keywords.
create function public.approve_offer_request(p_admin uuid, p_request uuid, p_commission bigint, p jsonb default '{}') returns void
language plpgsql set search_path = '' as $$
declare r public.offer_requests; v_mat public.materials;
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin' and is_active) then raise exception 'NOT_ALLOWED'; end if;
  if p_commission is null or p_commission < 0 then raise exception 'COMMISSION_REQUIRED'; end if;
  select * into r from public.offer_requests where id = p_request for update;
  if not found or r.status <> 'pending' then raise exception 'REQUEST_DONE'; end if;

  if r.material_id is null and nullif(p->>'use_material_id', '') is null then
    insert into public.materials (category_id, name_en, name_hi, brand, unit, keywords, hsn, gst_rate, image_url)
    values ((p->>'category_id')::uuid, trim(p->>'name_en'), coalesce(trim(p->>'name_hi'), ''), coalesce(trim(p->>'brand'), ''), r.unit,
      coalesce(p->>'keywords', ''), coalesce(p->>'hsn', ''), (p->>'gst_rate')::numeric, r.image_url) returning * into v_mat;
  else
    select * into v_mat from public.materials where id = coalesce(r.material_id, (p->>'use_material_id')::uuid) and is_active;
    if not found then raise exception 'ITEM_UNAVAILABLE'; end if;
    -- a rate per bag means nothing for a material sold by the kg
    if r.material_id is null and v_mat.unit <> r.unit then raise exception 'UNIT_MISMATCH'; end if;
  end if;

  insert into public.offers (supplier_id, material_id, supplier_rate, commission, min_qty) values (r.supplier_id, v_mat.id, r.supplier_rate, p_commission, r.min_qty)
  on conflict (supplier_id, material_id) do update set supplier_rate = excluded.supplier_rate, commission = excluded.commission,
    min_qty = excluded.min_qty, in_stock = true, is_active = true;
  -- if the same supplier also had an open request for the material this was matched to, that one stays open for its own decision
  update public.offer_requests set status = 'approved', decided_by = p_admin, decided_at = now() where id = r.id;
end $$;

create function public.reject_offer_request(p_admin uuid, p_request uuid, p_reason text) returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'admin' and is_active) then raise exception 'NOT_ALLOWED'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'REASON_REQUIRED'; end if;
  update public.offer_requests set status = 'rejected', reason = trim(p_reason), decided_by = p_admin, decided_at = now() where id = p_request and status = 'pending';
  if not found then raise exception 'REQUEST_DONE'; end if;
end $$;

alter table public.offer_requests enable row level security;
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant all on all tables    in schema public to service_role;
grant execute on all functions in schema public to service_role;
