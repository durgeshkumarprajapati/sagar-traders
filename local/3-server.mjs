// A small stand-in for Supabase on your own Postgres: sign-in, data and file storage.
// FOR LOCAL TESTING ONLY. It covers just what this app uses, and it listens only on this computer.
// npm run db:server
import http from "node:http";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { localOnly, pool } from "./common.mjs";

localOnly();

const { SUPABASE_URL, SUPABASE_SECRET_KEY: SECRET, SUPABASE_PUBLISHABLE_KEY: PUBLIC } = process.env;
if (!SECRET || !PUBLIC || SECRET === PUBLIC || !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(SUPABASE_URL ?? "")) {
  console.error("For local testing, .env needs:\nSUPABASE_URL=http://localhost:54321\nSUPABASE_PUBLISHABLE_KEY=sb_publishable_local\nSUPABASE_SECRET_KEY=sb_secret_local"); process.exit(1);
}
const FILES = resolve(dirname(fileURLToPath(import.meta.url)), "files");

// ---------- sign-in
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const mac = (s) => createHmac("sha256", SECRET).update(s).digest("base64url");
const now = () => Math.floor(Date.now() / 1000);
const token = (id, use, seconds) => { const t = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id, use, role: "authenticated", aud: "authenticated", iat: now(), exp: now() + seconds })}`; return `${t}.${mac(t)}`; };
const read = (t, use) => {
  try { const [h, p, s] = t.split("."); const c = JSON.parse(Buffer.from(p, "base64url")); return s === mac(`${h}.${p}`) && c.use === use && c.exp > now() ? c.sub : null; } catch { return null; }
};
const hash = (pw, salt = randomBytes(16).toString("hex")) => `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`;
const same = (pw, stored) => timingSafeEqual(Buffer.from(hash(pw, stored.split(":")[0])), Buffer.from(stored));
const user = (r) => ({ id: r.id, aud: "authenticated", role: "authenticated", email: r.email, app_metadata: {}, user_metadata: {}, created_at: r.created_at });
const session = (r) => ({ access_token: token(r.id, "access", 3600), token_type: "bearer", expires_in: 3600, expires_at: now() + 3600, refresh_token: token(r.id, "refresh", 30 * 86400), user: user(r) });
const byId = async (id) => (id ? (await pool.query("select * from auth.users where id = $1", [id])).rows[0] : undefined);
const byEmail = async (e) => (await pool.query("select * from auth.users where email = $1", [String(e).toLowerCase()])).rows[0];

async function auth(req, path, url, body, admin) {
  const b = body.length ? JSON.parse(body) : {};
  if (path === "token") {
    const r = url.searchParams.get("grant_type") === "password" ? await byEmail(b.email) : await byId(read(b.refresh_token ?? "", "refresh"));
    if (!r || (url.searchParams.get("grant_type") === "password" && !same(b.password ?? "", r.password_hash))) return [400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }];
    return [200, session(r)];
  }
  if (path === "user") { const r = await byId(read((req.headers.authorization ?? "").slice(7), "access")); return r ? [200, user(r)] : [401, { code: 401, msg: "Not signed in" }]; }
  if (path === "logout") return [204];
  if (path === "verify") { const r = await byId(read(b.token_hash ?? "", "link")); return r ? [200, session(r)] : [403, { code: 403, error_code: "otp_expired", msg: "Link expired" }]; }
  if (!path.startsWith("admin/")) return [404, { msg: "Not available locally" }];
  if (!admin) return [403, { code: 403, msg: "Secret key needed" }];
  if (path === "admin/generate_link") { const r = await byEmail(b.email); return r ? [200, { ...user(r), action_link: "", email_otp: "", hashed_token: token(r.id, "link", 300), redirect_to: "", verification_type: "magiclink" }] : [404, { msg: "No user" }]; }
  const id = path.split("/")[2];
  if (req.method === "POST") {
    if (await byEmail(b.email)) return [422, { code: 422, error_code: "email_exists", msg: "Already registered" }];
    return [200, user((await pool.query("insert into auth.users (email, password_hash) values ($1, $2) returning *", [b.email.toLowerCase(), hash(b.password)])).rows[0])];
  }
  if (req.method === "PUT") return [200, user((await pool.query("update auth.users set password_hash = $2 where id = $1 returning *", [id, hash(b.password)])).rows[0])];
  if (req.method === "DELETE") { await pool.query("delete from auth.users where id = $1", [id]); return [200, {}]; }
  return [404, { msg: "Not available locally" }];
}

// ---------- files, kept in local/files
function storage(req, path, body, admin) {
  const open = path.startsWith("object/public/materials/"), name = path.replace(/^object\/(public\/)?/, ""), file = resolve(FILES, decodeURIComponent(name));
  if (!file.startsWith(FILES + sep)) return [400, { message: "Bad path" }];
  if (!admin && !open) return [403, { message: "Secret key needed" }];
  if (req.method === "GET") { try { return [200, readFileSync(file), JSON.parse(readFileSync(`${file}.type`, "utf8"))]; } catch { return [404, { message: "File not found" }]; } }
  if (req.method === "DELETE") { // the body lists the files to delete from this bucket
    const list = JSON.parse(body).prefixes.map((p) => resolve(file, p)).filter((p) => p.startsWith(file + sep));
    for (const p of list) { rmSync(p, { force: true }); rmSync(`${p}.type`, { force: true }); }
    return [200, list.map((p) => ({ name: p.slice(file.length + 1) }))];
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, body); writeFileSync(`${file}.type`, JSON.stringify(req.headers["content-type"] ?? "application/octet-stream"));
  return [200, { Id: name, Key: name }];
}

// ---------- data: the part of Supabase's REST API that this app uses
const q = (s) => `"${s.replaceAll('"', '""')}"`;
const OPS = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
async function rest(req, path, url, body, admin) {
  const c = await pool.connect();
  try {
    await c.query("begin"); await c.query(`set local role ${admin ? "service_role" : "anon"}`);
    const prefer = req.headers.prefer ?? "", [name, fn] = path.split("/");
    let text, count;
    if (name === "rpc") {
      const a = JSON.parse(body.length ? body : "{}"), keys = Object.keys(a);
      const m = (await c.query("select p.proretset, p.prorettype::regtype::text ret, p.proargnames names, (select array_agg(t::regtype::text order by o) from unnest(p.proargtypes) with ordinality x(t, o)) types from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1", [fn])).rows[0];
      if (!m) throw Object.assign(new Error(`Function ${fn} not found`), { code: "PGRST202" });
      const args = keys.map((k, i) => { const at = m.names.indexOf(k); if (at < 0) throw new Error(`Unknown argument ${k}`); return `${q(k)} := $${i + 1}::${m.types[at]}`; }).join(", ");
      const vals = keys.map((k) => (a[k] !== null && typeof a[k] === "object" && !(Array.isArray(a[k]) && m.types[m.names.indexOf(k)].endsWith("[]")) ? JSON.stringify(a[k]) : a[k]));
      text = (await c.query(`select ${m.proretset ? "coalesce(json_agg(r), '[]')" : "to_json(r)"}::text j from public.${q(fn)}(${args}) r`, vals)).rows[0].j;
      if (m.ret === "void") text = "";
    } else {
      const table = `public.${q(name)}`, vals = [], where = []; let order = "", page = "", cols = "*";
      const v = (x) => `$${vals.push(x)}`;
      const test = (k, e) => {
        const not = e.startsWith("not."); if (not) e = e.slice(4);
        const i = e.indexOf("."), op = e.slice(0, i), x = e.slice(i + 1); let s;
        if (op === "in") s = `${q(k)}::text = any(${v(x.slice(1, -1).split(",").map((y) => y.replace(/^"|"$/g, "")))}::text[])`;
        else if (op === "is" && ["null", "true", "false"].includes(x)) s = `${q(k)} is ${x}`;
        else if (op === "like" || op === "ilike") s = `${q(k)} ${op} ${v(x.replaceAll("*", "%"))}`;
        else if (OPS[op]) s = `${q(k)} ${OPS[op]} ${v(x)}`; else throw new Error(`Filter ${op} is not available locally`);
        return not ? `not (${s})` : s;
      };
      for (const [k, x] of url.searchParams) {
        if (k === "select") cols = x === "*" ? "*" : x.split(",").map((y) => q(y.trim())).join(", ");
        else if (k === "order") order = ` order by ${x.split(",").map((y) => { const [n, ...d] = y.split("."); return q(n) + (d.includes("desc") ? " desc" : ""); }).join(", ")}`;
        else if (k === "limit" || k === "offset") page += ` ${k} ${Number(x) || 0}`;
        else if (k === "or") where.push(`(${x.slice(1, -1).split(",").map((y) => { const i = y.indexOf("."); return test(y.slice(0, i), y.slice(i + 1)); }).join(" or ")})`);
        else if (k !== "on_conflict" && k !== "columns") where.push(test(k, x));
      }
      const w = where.length ? ` where ${where.join(" and ")}` : "", M = req.method;
      if (M === "GET" || M === "HEAD") {
        if (prefer.includes("count=")) count = (await c.query(`select count(*)::int n from ${table}${w}`, vals)).rows[0].n;
        text = M === "HEAD" ? "" : (await c.query(`select coalesce(json_agg(r), '[]')::text j from (select ${cols} from ${table}${w}${order}${page}) r`, vals)).rows[0].j;
      } else {
        let sql;
        if (M === "DELETE") sql = `delete from ${table}${w} returning *`;
        else if (M === "PATCH") { const d = JSON.parse(body), row = v(JSON.stringify(d)); sql = `update ${table} set ${Object.keys(d).map((k) => `${q(k)} = (json_populate_record(null::${table}, ${row}::json)).${q(k)}`).join(", ")}${w} returning *`; }
        else {
          const rows = [JSON.parse(body)].flat(), keys = [...new Set(rows.flatMap(Object.keys))], list = keys.map(q).join(", "); let clash = "";
          if (prefer.includes("merge-duplicates")) {
            const pk = (await c.query("select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = $1::regclass and i.indisprimary", [table])).rows.map((r) => q(r.attname));
            clash = ` on conflict (${pk.join(", ")}) do update set ${keys.map((k) => `${q(k)} = excluded.${q(k)}`).join(", ")}`;
          }
          sql = `insert into ${table} (${list}) select ${list} from json_populate_recordset(null::${table}, ${v(JSON.stringify(rows))}::json)${clash} returning *`;
        }
        const out = (await c.query(`with x as (${sql}) select coalesce(json_agg(x), '[]')::text j from x`, vals)).rows[0].j;
        text = prefer.includes("return=representation") ? out : "";
      }
      if (text && (req.headers.accept ?? "").includes("pgrst.object")) {
        const a = JSON.parse(text);
        if (a.length !== 1) { await c.query("rollback"); return [406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: `The result contains ${a.length} rows`, hint: null }]; }
        text = JSON.stringify(a[0]);
      }
    }
    await c.query("commit");
    return [text ? 200 : req.method === "HEAD" ? 200 : 204, text ? Buffer.from(text) : undefined, "application/json", count === undefined ? {} : { "Content-Range": `*/${count}` }];
  } catch (e) {
    await c.query("rollback").catch(() => {});
    if (!/^[A-Z][A-Z_]+$/.test(e.message)) console.error(`Database: ${e.message} (${req.method} ${path})`); // UPPER_CASE codes are normal business rules
    return [400, { code: e.code ?? "XX000", message: e.message, details: null, hint: null }];
  } finally { c.release(); }
}

http.createServer((req, res) => {
  const parts = [];
  req.on("data", (d) => parts.push(d));
  req.on("end", async () => {
    const body = Buffer.concat(parts), url = new URL(req.url, "http://localhost"), admin = req.headers.apikey === SECRET;
    const m = url.pathname.match(/^\/(auth|rest|storage)\/v1\/(.+)$/);
    let out;
    try {
      const open = url.pathname.startsWith("/storage/v1/object/public/");
      if (!m) out = [404, { message: "Not found" }];
      else if (!open && !admin && req.headers.apikey !== PUBLIC) out = [401, { message: "Invalid API key" }];
      else out = m[1] === "auth" ? await auth(req, m[2], url, body, admin) : m[1] === "storage" ? storage(req, m[2], body, admin) : await rest(req, m[2], url, body, admin);
    } catch (e) { console.error(e); out = [500, { message: "Local server error" }]; }
    const [status, data, type = "application/json", extra = {}] = out;
    res.writeHead(status, { ...(data !== undefined && { "Content-Type": type }), ...extra });
    res.end(data === undefined ? undefined : Buffer.isBuffer(data) ? data : JSON.stringify(data));
  });
}).on("error", (e) => { console.error(e.code === "EADDRINUSE" ? "The local server is already running in another terminal." : e.message); process.exit(1); })
  .listen(Number(new URL(SUPABASE_URL).port), "127.0.0.1", async () => {
    try { await pool.query("select 1 from public.settings"); console.log(`Local Supabase stand-in is running at ${SUPABASE_URL}. Keep this terminal open.`); }
    catch (e) { console.error(`Cannot use the database: ${e.message}\nCheck DATABASE_URL, and run "npm run db:migrate" first.`); process.exit(1); }
  });
