// Runs the project's SQL files on the local database. Files that already ran are skipped, so it is safe to run again.
// npm run db:migrate              tables, rules, categories and materials
// npm run db:migrate -- --demo    the same, plus made-up suppliers and rates
import { readdirSync, readFileSync } from "node:fs";
import { pool } from "./common.mjs";

const root = new URL("../supabase/", import.meta.url);
const files = [
  ...readdirSync(new URL("migrations/", root)).filter((f) => f.endsWith(".sql")).sort().map((f) => `migrations/${f}`),
  "seed_base.sql", ...(process.argv.includes("--demo") ? ["seed_demo.sql"] : []),
];
const db = await pool.connect();
try {
  await db.query(`create schema if not exists auth;
    create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text unique not null, password_hash text not null, created_at timestamptz not null default now());
    create schema if not exists local; create table if not exists local.done (file text primary key, at timestamptz not null default now())`);
  for (const f of files) {
    if ((await db.query("select 1 from local.done where file = $1", [f])).rowCount) { console.log(`already done  ${f}`); continue; }
    await db.query("begin");
    try {
      await db.query(readFileSync(new URL(f, root), "utf8"));
      await db.query("insert into local.done (file) values ($1)", [f]);
      await db.query("commit");
      console.log(`done          ${f}`);
    } catch (e) { await db.query("rollback"); throw new Error(`${f}: ${e.message}`); }
  }
  console.log("\nDatabase is ready.");
} catch (e) { console.error(`\nStopped. ${e.message}`); process.exitCode = 1; } finally { db.release(); await pool.end(); }
