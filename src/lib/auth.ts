import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerClient } from "@supabase/ssr";
import { env } from "./env";
import { AppError, db, run } from "./db";
import type { Profile, Role } from "./types";

/** Session client: only used for signing in, signing out and checking who is signed in. */
export async function authClient() {
  const jar = await cookies();
  return createServerClient(env.supabaseUrl, env.supabasePublishableKey, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) jar.set(name, value, { ...options, httpOnly: true });
        } catch {
          // Server Components cannot set cookies; proxy.ts refreshes them instead.
        }
      },
    },
  });
}

/** Supabase needs an email per user. People sign in with a mobile number, so we derive one that is never mailed. */
export const loginEmail = (phone: string) => `${phone}@phone.sagartraders.local`;

/** The person a session cookie names, unchecked. */
function claimed(token: string): string | null {
  try { const { sub } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()); return typeof sub === "string" && /^[0-9a-f-]{36}$/i.test(sub) ? sub : null; } catch { return null; }
}
export const getProfile = cache(async (): Promise<Profile | null> => {
  const jar = await cookies();
  if (!jar.getAll().some((c) => c.name.startsWith("sb-"))) return null;
  const { auth } = await authClient(), token = (await auth.getSession()).data.session?.access_token, id = token && claimed(token);
  if (!id) return null;
  // The cookie says who this is, but it is not believed until Supabase confirms it. Both questions are asked together to save a wait.
  const [{ data }, p] = await Promise.all([auth.getUser(token), run<Profile | null>(db().from("profiles").select("*").eq("id", id).maybeSingle())]);
  return data.user?.id === id && p?.is_active ? p : null;
});

export const homeFor = (role: Role) => (role === "admin" ? "/admin" : role === "supplier" ? "/supplier" : "/");

/** For pages: sends the visitor to sign in, or to their own area. */
export async function requireRole(role: Role, next?: string): Promise<Profile> {
  const p = await getProfile();
  if (!p) redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  if (p.role !== role) redirect(homeFor(p.role));
  return p;
}
/** For actions: throws a friendly error instead of redirecting. */
export async function assertRole(...roles: Role[]): Promise<Profile> {
  const p = await getProfile();
  if (!p) throw new AppError("SIGN_IN_FIRST");
  if (!roles.includes(p.role)) throw new AppError("NOT_ALLOWED");
  return p;
}
