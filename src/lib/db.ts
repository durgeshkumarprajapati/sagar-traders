import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "./env";

/** A business rule said no. `code` maps to a friendly message (err_<code>) in the dictionaries. */
export class AppError extends Error {
  constructor(public code: string) { super(code); }
}

const make = () =>
  createClient(env.supabaseUrl, env.supabaseSecretKey, { auth: { persistSession: false, autoRefreshToken: false } });

let client: ReturnType<typeof make> | undefined;

/** Full-access database client. Server only: every caller must check who the user is first. */
export const db = () => (client ??= make());

type Res = { data: unknown; error: { message: string; code?: string } | null };

/** Unwraps a Supabase result. Database rule codes (UPPER_CASE) become AppError; the rest is a real fault. */
export async function run<T>(q: PromiseLike<Res>): Promise<T> {
  const { data, error } = await q;
  if (error) {
    if (/^[A-Z][A-Z_]{3,}$/.test(error.message)) throw new AppError(error.message);
    if (error.code === "23505") throw new AppError("DUPLICATE");
    throw new Error(`Database: ${error.message}`);
  }
  return data as T;
}
export const rpc = <T>(fn: string, args: Record<string, unknown> = {}) => run<T>(db().rpc(fn, args));
