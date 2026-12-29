import "server-only";
import { unstable_rethrow } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { AppError, rpc } from "./db";
import { getT } from "./locale";
import { isKey } from "./i18n";
import { cleanPhone, gstinOk, toPaise } from "./format";
import type { ActionResult } from "./types";

/** Runs a server action and turns every failure into a message a person can act on. */
export async function safe(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await fn();
  } catch (e) {
    unstable_rethrow(e);
    const { t } = await getT();
    if (e instanceof z.ZodError) {
      const fields: Record<string, string> = {};
      for (const i of e.issues) {
        const name = String(i.path[0] ?? "");
        if (!fields[name]) fields[name] = t(isKey(i.message) ? i.message : "v_required");
      }
      return { ok: false, error: t("err_CHECK_FIELDS"), fields };
    }
    if (e instanceof AppError) {
      const k = `err_${e.code}`;
      return { ok: false, error: t(isKey(k) ? k : "err_UNKNOWN") };
    }
    console.error("Action failed", e);
    return { ok: false, error: t("err_UNKNOWN") };
  }
}

export async function limit(name: string, max: number, seconds: number, id?: string) {
  const key = id ?? (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (!(await rpc<boolean>("hit_rate_limit", { p_key: `${name}:${key}`, p_max: max, p_seconds: seconds }))) throw new AppError("TOO_MANY");
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
/** Form field building blocks. Messages are dictionary keys. */
export const f = {
  text: (max: number, min = 1) => z.preprocess(str, z.string().min(min, min > 1 ? "v_too_short" : "v_required").max(max, "v_too_long")),
  optional: (max: number) => z.preprocess(str, z.string().max(max, "v_too_long")),
  phone: z.preprocess((v) => cleanPhone(str(v)) ?? "", z.string().min(1, "v_phone")),
  phoneOptional: z.preprocess((v) => (str(v) === "" ? "" : (cleanPhone(str(v)) ?? "bad")), z.string().refine((s) => s !== "bad", "v_phone")),
  password: z.preprocess((v) => (typeof v === "string" ? v : ""), z.string().min(8, "v_password").max(72, "v_too_long")),
  email: z.preprocess((v) => str(v).toLowerCase(), z.string().max(120, "v_too_long").regex(/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, "v_email")),
  pincode: z.preprocess(str, z.string().regex(/^\d{6}$/, "v_pincode")),
  gstin: z.preprocess((v) => str(v).toUpperCase(), z.string().refine((s) => !s || gstinOk(s), "v_gstin")),
  rupees: (min = 0) => z.preprocess((v) => toPaise(str(v)) ?? -1, z.number().min(0, "v_amount").refine((n) => n >= min, "v_amount_positive")),
  int: (min: number, max: number) => z.preprocess((v) => (/^\d+$/.test(str(v)) ? Number(v) : NaN), z.number("v_number").min(min, "v_number_range").max(max, "v_number_range")),
  qty: z.preprocess((v) => (/^\d+(\.\d{1,2})?$/.test(str(v)) ? Number(v) : NaN), z.number("v_number").positive("v_number")),
  check: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
  id: z.preprocess((v) => str(v), z.uuid("v_choose")),
  url: z.preprocess(str, z.string().regex(/^$|^https:\/\/\S+$/, "v_url")),
};
export const parse = <S extends z.ZodType>(schema: S, fd: FormData): z.infer<S> => schema.parse(Object.fromEntries(fd));
