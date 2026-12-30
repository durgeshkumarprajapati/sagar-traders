"use server";
import { createHmac, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { authClient, assertRole, getProfile, homeFor, loginEmail } from "@/lib/auth";
import { AppError, db, rpc, run } from "@/lib/db";
import { env, live } from "@/lib/env";
import { f, limit, parse, safe } from "@/lib/action";
import { cleanPhone } from "@/lib/format";
import { getLocale, getT } from "@/lib/locale";
import { checkSmsCode, sendSmsCode } from "@/lib/sms";
import { mailCode } from "@/lib/mail";
import { sendCode } from "@/lib/whatsapp";
import type { ActionResult, Locale, Profile } from "@/lib/types";

const hash = (phone: string, code: string) => createHmac("sha256", env.supabaseSecretKey).update(`${phone}:${code}`).digest("hex");
type Purpose = "signup" | "reset" | "login";
const safeNext = (v: unknown) => (typeof v === "string" && /^\/(?![/\\])/.test(v) ? v : null);

const byWhatsapp = async (phone: string, code: string, locale: Locale) => {
  try { await sendCode(phone, code, locale); } catch (e) { console.error("Code not sent", e); throw new AppError("CODE_NOT_SENT"); }
};
async function issueCode(phone: string, purpose: Purpose, send: (code: string) => Promise<void>) {
  await limit("code", 4, 3600, phone);
  await limit("code-ip", 15, 3600);
  const code = String(randomInt(100000, 1000000));
  await run(db().from("otps").upsert({ phone, purpose, code_hash: hash(phone, code), attempts: 0, expires_at: new Date(Date.now() + 10 * 60e3).toISOString() }));
  await send(code);
}
/** How a forgotten password is proved: the email in the account, else SMS (Twilio), else WhatsApp, whichever is set up. */
const resetBy = (p: Profile | null) => (live.mail() && (!p || p.email) ? "mail" : live.sms() ? "sms" : live.whatsapp() ? "whatsapp" : null);
async function issueResetCode(p: Profile) {
  const by = resetBy(p);
  if (!by) throw new AppError("NO_EMAIL_SAVED");
  if (by === "mail") return issueCode(p.phone, "reset", (code) => mailCode(p.email!, p.full_name, code, p.locale));
  if (by === "whatsapp") return issueCode(p.phone, "reset", (code) => byWhatsapp(p.phone, code, p.locale));
  await limit("code", 4, 3600, p.phone);
  await limit("code-ip", 15, 3600);
  await sendSmsCode(p.phone);
}
async function checkCode(phone: string, purpose: Purpose, code: string) {
  if (!(await rpc<boolean>("verify_otp", { p_phone: phone, p_purpose: purpose, p_hash: hash(phone, code) }))) throw new AppError("BAD_CODE");
}
async function signIn(phone: string, password: string) {
  const { data, error } = await (await authClient()).auth.signInWithPassword({ email: loginEmail(phone), password });
  if (error || !data.user) {
    if (error && (error.status ?? 0) >= 500) throw error;
    throw new AppError("BAD_LOGIN");
  }
  return data.user.id;
}

export async function signup(fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const v = parse(z.object({ full_name: f.text(80, 2), phone: f.phone, email: f.email, password: f.password, agree: f.check.refine((x) => x, "v_agree") }), fd);
    await limit("signup", 20, 3600);
    const { l, t } = await getT();
    if (await run(db().from("profiles").select("id").eq("phone", v.phone).maybeSingle())) throw new AppError("PHONE_TAKEN");
    if (v.email && (await run(db().from("profiles").select("id").eq("email", v.email).maybeSingle()))) throw new AppError("EMAIL_TAKEN");
    if (live.whatsapp()) {
      const code = String(fd.get("code") ?? "").trim();
      if (!code) { await issueCode(v.phone, "signup", (x) => byWhatsapp(v.phone, x, l)); return { ok: true, message: t("code_sent"), data: { needCode: true } }; }
      await checkCode(v.phone, "signup", code);
    }
    const { data, error } = await db().auth.admin.createUser({ email: loginEmail(v.phone), password: v.password, email_confirm: true });
    if (error) { if (error.status === 422) throw new AppError("PHONE_TAKEN"); throw error; }
    try {
      await run(db().from("profiles").insert({ id: data.user.id, full_name: v.full_name, phone: v.phone, email: v.email || null, locale: l, phone_verified: live.whatsapp() }));
    } catch (e) { await db().auth.admin.deleteUser(data.user.id); throw e; }
    await signIn(v.phone, v.password);
    return { ok: true, redirect: safeNext(fd.get("next")) ?? "/", message: t("welcome", { name: v.full_name }) };
  });
}

/** Opens the right page after a correct password or code. */
async function enter(id: string, next: unknown): Promise<ActionResult> {
  const p = await run<Profile | null>(db().from("profiles").select("*").eq("id", id).maybeSingle());
  if (!p?.is_active) { await (await authClient()).auth.signOut({ scope: "local" }); throw new AppError("ACCOUNT_OFF"); }
  (await cookies()).set("lang", p.locale, { maxAge: 31536000, sameSite: "lax", path: "/" });
  return { ok: true, redirect: (p.role === "customer" && safeNext(next)) || homeFor(p.role) };
}

/** Mobile number or email, with a password. */
export async function login(fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const v = parse(z.object({ login: f.text(120), password: f.text(72) }), fd);
    let phone = cleanPhone(v.login);
    if (!phone && !v.login.includes("@")) throw new z.ZodError([{ code: "custom", path: ["login"], message: "v_login", input: v.login }]);
    await limit("login-ip", 40, 900);
    await limit("login", 8, 900, phone ?? v.login.toLowerCase());
    phone ??= (await run<{ phone: string } | null>(db().from("profiles").select("phone").eq("email", v.login.toLowerCase()).maybeSingle()))?.phone ?? null;
    if (!phone) throw new AppError("BAD_LOGIN");
    return enter(await signIn(phone, v.password), fd.get("next"));
  });
}

/** Mobile number with a WhatsApp code, no password. */
export async function loginWithCode(fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    if (!live.whatsapp()) throw new AppError("CODE_NOT_SENT");
    const { phone } = parse(z.object({ phone: f.phone }), fd), { t } = await getT();
    const p = await run<Profile | null>(db().from("profiles").select("*").eq("phone", phone).eq("is_active", true).maybeSingle());
    const code = String(fd.get("code") ?? "").trim();
    if (!code) {
      if (p) await issueCode(phone, "login", (x) => byWhatsapp(phone, x, p.locale));
      return { ok: true, message: t("code_sent"), data: { needCode: true } }; // same answer whether or not the number exists
    }
    if (!p) throw new AppError("BAD_CODE");
    await checkCode(phone, "login", code);
    // The code is proven, so make a one-time sign-in for this account. Nothing is emailed.
    const link = await db().auth.admin.generateLink({ type: "magiclink", email: loginEmail(phone) });
    if (link.error) throw link.error;
    const { data, error } = await (await authClient()).auth.verifyOtp({ type: "magiclink", token_hash: link.data.properties.hashed_token });
    if (error || !data.user) throw error ?? new Error("No session after code sign-in");
    if (!p.phone_verified) await run(db().from("profiles").update({ phone_verified: true }).eq("id", p.id));
    return enter(data.user.id, fd.get("next"));
  });
}

/** Clients, suppliers and the admin: a code to their email or mobile number, then a new password. */
export async function resetPassword(fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const { t } = await getT();
    if (!live.mail() && !live.sms() && !live.whatsapp()) throw new AppError("RESET_BY_PHONE");
    const { login: who } = parse(z.object({ login: f.text(120) }), fd), phone = cleanPhone(who), email = who.toLowerCase();
    if (!phone && !email.includes("@")) throw new z.ZodError([{ code: "custom", path: ["login"], message: "v_login", input: who }]);
    await limit("reset-ip", 40, 3600);
    const p = await run<Profile | null>(db().from("profiles").select("*").eq(phone ? "phone" : "email", phone ?? email).eq("is_active", true).maybeSingle()), by = resetBy(p);
    const code = String(fd.get("code") ?? "").trim();
    if (!code) {
      if (p) await issueResetCode(p);
      return { ok: true, message: t(by === "mail" ? "code_sent_mail" : by === "sms" ? "code_sent_sms" : "code_sent"), data: { needCode: true, by } }; // no hint when there is no such account
    }
    const v = parse(z.object({ password: f.password }), fd);
    if (!p) throw new AppError("BAD_CODE");
    await limit("code-try", 30, 3600);
    if (by === "sms") await checkSmsCode(p.phone, code); else await checkCode(p.phone, "reset", code);
    const { error } = await db().auth.admin.updateUserById(p.id, { password: v.password });
    if (error) throw error;
    return { ok: true, redirect: "/login", message: t("password_changed") };
  });
}

export async function logout(): Promise<ActionResult> {
  return safe(async () => { await (await authClient()).auth.signOut({ scope: "local" }); return { ok: true, redirect: "/" }; });
}

export async function setLanguage(l: Locale): Promise<void> {
  const locale: Locale = l === "hi" ? "hi" : "en";
  (await cookies()).set("lang", locale, { maxAge: 31536000, sameSite: "lax", path: "/" });
  const p = await getProfile().catch(() => null);
  if (p) await db().from("profiles").update({ locale }).eq("id", p.id);
}

export async function updateAccount(fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const p = await assertRole("customer", "supplier", "admin");
    const v = parse(z.object({ full_name: f.text(80, 2), email: f.email }), fd);
    if ((v.email || null) !== p.email) { // this address can reset the password, so an unlocked phone is not enough to change it
      const { current } = parse(z.object({ current: f.text(72) }), fd);
      await limit("pw", 8, 900, p.id);
      try { await signIn(p.phone, current); } catch (e) { throw e instanceof AppError ? new AppError("BAD_CURRENT_PASSWORD") : e; }
    }
    try { await run(db().from("profiles").update({ full_name: v.full_name, email: v.email || null }).eq("id", p.id)); }
    catch (e) { throw e instanceof AppError && e.code === "DUPLICATE" ? new AppError("EMAIL_TAKEN") : e; }
    return { ok: true, message: (await getT()).t("saved") };
  });
}
export async function changePassword(fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const p = await assertRole("customer", "supplier", "admin");
    const v = parse(z.object({ current: f.text(72), password: f.password }), fd);
    await limit("pw", 8, 900, p.id);
    try { await signIn(p.phone, v.current); } catch (e) { throw e instanceof AppError ? new AppError("BAD_CURRENT_PASSWORD") : e; }
    const { error } = await db().auth.admin.updateUserById(p.id, { password: v.password });
    if (error) throw error;
    await signIn(p.phone, v.password);
    return { ok: true, message: (await getT()).t("password_changed") };
  });
}

/* Push notifications and the in-app bell */
export async function savePush(sub: { endpoint: string; p256dh: string; auth: string }): Promise<ActionResult> {
  return safe(async () => {
    const p = await assertRole("customer", "supplier", "admin");
    const v = z.object({ endpoint: z.string().url().startsWith("https://").max(1000), p256dh: z.string().max(200), auth: z.string().max(100) }).parse(sub);
    await run(db().from("push_subscriptions").upsert({ ...v, user_id: p.id }));
    return { ok: true, message: (await getT()).t("push_on_done") };
  });
}
export async function removePush(endpoint: string): Promise<ActionResult> {
  return safe(async () => {
    const p = await assertRole("customer", "supplier", "admin");
    await run(db().from("push_subscriptions").delete().eq("endpoint", String(endpoint)).eq("user_id", p.id));
    return { ok: true, message: (await getT()).t("push_off_done") };
  });
}
/** Marks one opened notification as read. */
export async function markRead(id: number): Promise<void> {
  const p = await getProfile();
  if (p && Number.isSafeInteger(id)) await run(db().from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).eq("user_id", p.id).is("read_at", null));
}
export async function markAllRead(): Promise<ActionResult> {
  return safe(async () => {
    const p = await assertRole("customer", "supplier", "admin");
    await run(db().from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", p.id).is("read_at", null));
    return { ok: true };
  });
}
export const currentLocale = async () => getLocale();
