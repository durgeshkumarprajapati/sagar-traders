import { createRequire } from "node:module";
const pg = createRequire(import.meta.url)("pg");

const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL is missing. Add it to .env."); process.exit(1); }
let host;
try { host = new URL(url).hostname; } catch { console.error("DATABASE_URL in .env is not a valid address. In the password, write @ as %40, # as %23 and / as %2F."); process.exit(1); }

export const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(host);
export const isSupabase = /\.supabase\.(com|co)$/.test(host);
export { host };
/** For the tools that must never touch a real database. */
export function localOnly() {
  if (!isLocal) { console.error("This only works with a database on this computer. In .env, point DATABASE_URL at localhost."); process.exit(1); }
}
// Supabase signs its database certificate itself, so the connection is encrypted but the certificate is not checked.
const clean = new URL(url);
if (!isLocal) clean.searchParams.delete("sslmode");
export const pool = new pg.Pool({ connectionString: clean.toString(), connectionTimeoutMillis: 15000, ...(!isLocal && { ssl: { rejectUnauthorized: false } }) });
