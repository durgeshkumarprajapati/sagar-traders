import { createRequire } from "node:module";
const pg = createRequire(import.meta.url)("pg");

const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL is missing. Add it to .env."); process.exit(1); }
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) {
  console.error("These local tools only work with a database on this computer. For Supabase, use its SQL editor."); process.exit(1);
}
export const pool = new pg.Pool({ connectionString: url });
