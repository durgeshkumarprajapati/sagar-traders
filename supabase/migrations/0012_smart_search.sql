-- Smarter search: the list the app searches in, and what people looked for and did not find.
-- This file only adds things. The old search_materials() stays and is still used for browsing.

-- Every active material with its search words and today's rates. Material nobody has in stock is included, so the client sees that it is known.
create function public.search_catalogue() returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (
    select m.id, m.name_en, m.name_hi, m.brand, m.unit, m.image_url, m.keywords, c.slug as category_slug, c.name_en as category_en, c.name_hi as category_hi,
      o.min_price, o.max_price, coalesce(o.supplier_count, 0) as supplier_count, coalesce(o.updated_at, m.created_at) as updated_at, coalesce(o.supplier_count, 0) > 0 as in_stock
    from public.materials m join public.categories c on c.id = m.category_id
    left join (select material_id, min(sell_price) as min_price, max(sell_price) as max_price, count(*)::int as supplier_count, max(updated_at) as updated_at from public.public_offers where in_stock group by material_id) o on o.material_id = m.id
    where m.is_active order by c.sort, m.name_en limit 5000) x;
$$;

-- What was searched without a proper answer. Only the words are kept, never who searched.
create table public.search_misses (
  query text primary key check (length(query) between 2 and 80),
  kind text not null check (kind in ('none', 'close', 'stock')),   -- nothing at all, only similar material, or found but out of stock
  times int not null default 1,
  by_voice int not null default 0,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create index on public.search_misses (last_at desc);

create function public.log_search_miss(p_query text, p_kind text, p_voice boolean) returns void language plpgsql set search_path = '' as $$
begin
  insert into public.search_misses as s (query, kind, by_voice) values (p_query, p_kind, p_voice::int)
  on conflict (query) do update set times = s.times + 1, by_voice = s.by_voice + excluded.by_voice, kind = excluded.kind, last_at = now();
  delete from public.search_misses where last_at < now() - interval '180 days';
  delete from public.search_misses where query in (select query from public.search_misses order by times desc, last_at desc offset 1000);  -- keeps the list small
end $$;

alter table public.search_misses enable row level security;
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant all on all tables    in schema public to service_role;
grant execute on all functions in schema public to service_role;
