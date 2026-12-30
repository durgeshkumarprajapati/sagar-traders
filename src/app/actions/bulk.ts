"use server";
import { after } from "next/server";
import { z } from "zod";
import { assertRole } from "@/lib/auth";
import { AppError, db, rpc, run } from "@/lib/db";
import { f, limit, parse, safe } from "@/lib/action";
import { DECIMAL_UNITS, todayIST } from "@/lib/format";
import { getT } from "@/lib/locale";
import { notifyBulkQuote, notifyBulkRequest } from "@/lib/notify";
import type { ActionResult } from "@/lib/types";

const id = (v: string) => z.uuid().parse(v);

/** Client: asks suppliers for a special price on a large quantity. */
export async function askBulk(fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("customer");
    const v = parse(z.object({ material_id: f.id, qty: f.qty, pincode: f.pincode, needed_by: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/, "v_day").refine((d) => !d || d >= todayIST(), "v_day").default(""), note: f.optional(300) }), fd);
    await limit("bulk", 20, 86400, me.id);
    const m = await run<{ unit: string } | null>(db().from("materials").select("unit").eq("id", v.material_id).eq("is_active", true).maybeSingle());
    if (!m) throw new AppError("ITEM_UNAVAILABLE");
    if (v.qty > 1000000 || (!DECIMAL_UNITS.includes(m.unit) && !Number.isInteger(v.qty))) throw new AppError("BAD_QUANTITY");
    if (!(await run<unknown[]>(db().from("service_pincodes").select("pincode").eq("pincode", v.pincode).eq("is_active", true))).length) throw new AppError("OUT_OF_AREA");
    const r = await run<{ id: string }>(db().from("bulk_requests").insert({ ...v, needed_by: v.needed_by || null, customer_id: me.id }).select("id").single());
    after(() => notifyBulkRequest(r.id));
    return { ok: true, message: (await getT()).t("bulk_sent"), redirect: `/bulk/${r.id}` };
  });
}
/** Client or admin: closes a request that is no longer needed. */
export async function closeBulk(requestId: string): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("customer", "admin");
    let q = db().from("bulk_requests").update({ status: "closed" }).eq("id", id(requestId));
    if (me.role === "customer") q = q.eq("customer_id", me.id);
    if (!(await run<unknown[]>(q.select("id"))).length) throw new AppError("BULK_CLOSED");
    return { ok: true, message: (await getT()).t("bulk_closed_done") };
  });
}
/** Supplier: offers a price, or changes one already sent. The admin sees it first. */
export async function sendQuote(requestId: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("supplier");
    const v = parse(z.object({ rate: f.rupees(1), delivery: f.rupees(), days: f.int(1, 15), note: f.optional(300) }), fd);
    await limit("quote", 60, 3600, me.id);
    const quote = await rpc<string>("send_bulk_quote", { p_user: me.id, p_request: id(requestId), p_rate: v.rate, p_delivery: v.delivery, p_days: v.days, p_note: v.note });
    after(() => notifyBulkQuote(quote, "bulk_quote"));
    return { ok: true, message: (await getT()).t("quote_sent") };
  });
}
/** Admin: adds the commission and shows the price to the client. */
export async function shareQuote(quoteId: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("admin"), { commission } = parse(z.object({ commission: f.rupees() }), fd);
    await rpc("answer_bulk_quote", { p_admin: me.id, p_quote: id(quoteId), p_commission: commission, p_reason: "" });
    after(() => notifyBulkQuote(quoteId, "bulk_shared"));
    return { ok: true, message: (await getT()).t("quote_shared") };
  });
}
export async function declineQuote(quoteId: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("admin"), { reason } = parse(z.object({ reason: f.text(300, 3) }), fd);
    await rpc("answer_bulk_quote", { p_admin: me.id, p_quote: id(quoteId), p_commission: null, p_reason: reason });
    after(() => notifyBulkQuote(quoteId, "bulk_declined"));
    return { ok: true, message: (await getT()).t("quote_declined") };
  });
}
