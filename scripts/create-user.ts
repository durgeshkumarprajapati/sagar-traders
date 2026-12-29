/** Creates an admin, or demo sign-ins. Reads .env.
 *  npm run create-admin -- 9876543210 "Sagar" "a-strong-password"
 *  npm run demo-logins -- "a-demo-password"      (one client and one sign-in per demo supplier) */
import { createClient } from "@supabase/supabase-js";

const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) throw new Error("Fill SUPABASE_URL and SUPABASE_SECRET_KEY in .env first.");
const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

async function make(phone: string, full_name: string, password: string, role: string, supplier_id: string | null = null) {
  if (!/^[6-9]\d{9}$/.test(phone)) throw new Error("The mobile number must be 10 digits.");
  if ((password ?? "").length < 8) throw new Error("The password needs at least 8 characters.");
  const { data, error } = await db.auth.admin.createUser({ email: `${phone}@phone.sagartraders.local`, password, email_confirm: true });
  if (error) throw new Error(`${phone}: ${error.message}`);
  const res = await db.from("profiles").insert({ id: data.user.id, phone, full_name, role, supplier_id, phone_verified: true });
  if (res.error) { await db.auth.admin.deleteUser(data.user.id); throw new Error(`${phone}: ${res.error.message}`); }
  console.log(`Created ${role}: ${full_name}, sign in with ${phone}`);
}

async function main() {
  const [mode, ...a] = process.argv.slice(2);
  if (mode === "admin") return make(a[0], a[1], a[2], "admin");
  const { data, error } = await db.from("suppliers").select("id,name,phone").like("name", "Demo %").order("phone");
  if (error) throw new Error(error.message);
  for (const s of data) await make(s.phone, s.name, a[0], "supplier", s.id);
  await make("9000000009", "Demo Client", a[0], "customer");
}
main().catch((e) => { console.error(e.message); process.exit(1); });
