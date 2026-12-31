// Runs the project's SQL files on the database in DATABASE_URL: your own Postgres, or your Supabase project.
// Files that already ran are skipped, so it is safe to run again. On Supabase it shows what it will run and asks first.
// npm run db:migrate              tables, rules, categories and materials
// npm run db:migrate -- --demo    the same, plus made-up suppliers and rates
// npm run db:migrate -- --yes     do not ask
import { readdirSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { host, isLocal, isSupabase, pool } from "./common.mjs";

const root = new URL("../supabase/", import.meta.url), flag = (f) => process.argv.includes(f);
const files = [
  ...readdirSync(new URL("migrations/", root)).filter((f) => f.endsWith(".sql")).sort().map((f) => `migrations/${f}`),
  "seed_base.sql", ...(flag("--demo") ? ["seed_demo.sql"] : []),
];
// How to tell that a file was already run by hand, with psql or in Supabase's SQL editor.
const thing = (n) => `to_regclass('public.${n}') is not null`, fn = (n) => `exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = '${n}')`;
const column = (t, c) => `exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = '${t}' and column_name = '${c}')`;
const FOUND = {
  "migrations/0001_schema.sql": thing("orders"), "migrations/0002_functions.sql": fn("place_order"),
  "migrations/0003_security.sql": "coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.orders')), false)",
  "migrations/0004_release_2.sql": thing("order_proofs"), "migrations/0005_reports.sql": fn("admin_report"), "migrations/0006_supplier_requests.sql": thing("offer_requests"),
  "migrations/0007_dashboard.sql": fn("admin_analytics"), "migrations/0008_product_photos.sql": column("offer_request_list", "sent_image_url"), "migrations/0009_any_supplier.sql": fn("reassign_order_to"),
  "migrations/0010_easier_orders.sql": thing("client_sites"), "migrations/0011_bulk_problems_alerts.sql": thing("bulk_requests"),
  "migrations/0012_smart_search.sql": thing("search_misses"), "migrations/0013_offers.sql": fn("order_offer"),
};
const ROWS = { "seed_base.sql": "categories", "seed_demo.sql": "suppliers" }; // starting data is never added twice

const HELP = {
  ENETUNREACH: "This address needs IPv6. Use the Session pooler address from Supabase: Connect > Session pooler.", ENOTFOUND: "The address was not found. Copy it again from Supabase: Connect > Session pooler.",
  ECONNREFUSED: "Nothing is answering at this address. Is the database running?", "28P01": "The password is wrong. In .env, write @ as %40, # as %23 and / as %2F.",
};
let db;
try {
  if (!isLocal && !isSupabase) throw new Error("DATABASE_URL must be a database on this computer or a Supabase project.");
  if (new URL(process.env.DATABASE_URL).port === "6543") throw new Error("This is the Transaction pooler (port 6543). Use the Session pooler address, with port 5432.");
  db = await pool.connect();
  console.log(isLocal ? "Database: on this computer\n" : `Database: SUPABASE (${decodeURIComponent(new URL(process.env.DATABASE_URL).username).split(".")[1] ?? host})\n`);
  // Supabase already has its own sign-in tables. They are made here only for a database on this computer.
  if (isLocal) await db.query(`create schema if not exists auth;
    create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text unique not null, password_hash text not null, created_at timestamptz not null default now())`);
  await db.query("create schema if not exists local; create table if not exists local.done (file text primary key, at timestamptz not null default now())");

  const todo = [];
  for (const f of files) {
    let done = (await db.query("select 1 from local.done where file = $1", [f])).rowCount > 0;
    if (!done) {
      if (FOUND[f]) done = (await db.query(`select ${FOUND[f]} as yes`)).rows[0].yes;
      else if (ROWS[f] && (await db.query(`select ${thing(ROWS[f])} as yes`)).rows[0].yes) done = (await db.query(`select 1 from public.${ROWS[f]} limit 1`)).rowCount > 0;
      if (done) await db.query("insert into local.done (file) values ($1)", [f]); // ran by hand earlier: remember it
    }
    if (done) console.log(`already done  ${f}`); else todo.push(f);
  }
  if (todo.length && !isLocal && !flag("--yes")) {
    console.log(`\nThese will run on your live Supabase database:\n${todo.map((f) => `  ${f}`).join("\n")}\n`);
    if (!process.stdin.isTTY) throw new Error("Add --yes to run without being asked.");
    const ask = createInterface({ input: process.stdin, output: process.stdout }), said = await ask.question("Run them now? Type yes: ");
    ask.close();
    if (!/^y(es)?$/i.test(said.trim())) { console.log("\nNothing was changed."); todo.length = 0; process.exitCode = 1; }
  }
  for (const f of todo) {
    await db.query("begin");
    try {
      await db.query(readFileSync(new URL(f, root), "utf8"));
      await db.query("insert into local.done (file) values ($1)", [f]);
      await db.query("commit");
      console.log(`done          ${f}`);
    } catch (e) { await db.query("rollback"); throw new Error(`${f}: ${e.message}. This file changed nothing.`); }
  }
  if (!process.exitCode) {
    if (!isLocal) await db.query("notify pgrst, 'reload schema'"); // so Supabase's API sees the new tables at once
    console.log("\nDatabase is ready.");
  }
} catch (e) { console.error(`\nStopped. ${HELP[e.code] ?? (e.message || e.code)}`); process.exitCode = 1; } finally { db?.release(); await pool.end(); }
