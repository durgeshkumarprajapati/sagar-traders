-- Run once as the postgres superuser. For your own computer only.
create role sagar_traders_admin login password 'sagar_traders';
create database sagar_traders owner sagar_traders_admin;

-- The three roles every Supabase project already has.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
grant anon, authenticated, service_role to sagar_traders_admin;
