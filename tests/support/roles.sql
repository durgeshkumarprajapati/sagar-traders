-- Minimal pieces a Supabase database already has, for tests on plain Postgres.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, password text, meta jsonb);
