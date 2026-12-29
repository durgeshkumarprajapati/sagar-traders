#!/usr/bin/env bash
# Rebuilds a scratch Postgres database from the migrations. Usage: PGURL=postgres://... scripts/test-db.sh
set -euo pipefail
cd "$(dirname "$0")/.."
: "${PGURL:?Set PGURL to a scratch Postgres server, e.g. postgres://postgres@localhost:5432}"
psql -q "$PGURL/postgres" -c 'drop database if exists sagar_test with (force)' -c 'create database sagar_test' \
  -c 'drop role if exists anon' -c 'drop role if exists authenticated' -c 'drop role if exists service_role'
for f in tests/support/roles.sql supabase/migrations/*.sql supabase/seed_base.sql supabase/seed_demo.sql; do
  psql -q -v ON_ERROR_STOP=1 "$PGURL/sagar_test" -f "$f"
done
