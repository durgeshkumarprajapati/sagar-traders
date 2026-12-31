"use server";
import { after } from "next/server";
import { z } from "zod";
import { assertRole, getProfile } from "@/lib/auth";
import { AppError, db, rpc, run } from "@/lib/db";
import { f, limit, parse, safe } from "@/lib/action";
import { cleanPhone } from "@/lib/format";
import { getT } from "@/lib/locale";
import { checkoutSignatureOk, confirmPayment, openPayment, refundOrder } from "@/lib/razorpay";
import { notifyOrder } from "@/lib/notify";
import { savedInvoice } from "@/lib/invoice-store";
import { storePhoto } from "@/lib/photo";
import { sendInvoice } from "@/lib/whatsapp";
import type { ActionResult, Deal, PublicOffer } from "@/lib/types";

export async function getOffers(ids: string[]): Promise<PublicOffer[]> {
  const ok = z.array(z.uuid()).max(100).safeParse(ids);
  if (!ok.success || !ok.data.length) return [];
  return run<PublicOffer[]>(db().from("public_offers").select("*").in("id", ok.data));
}

/** What to put in the cart to repeat an order, at today's rates. A material its supplier no longer has comes from the cheapest supplier who has it. */
export async function orderAgain(orderId: string): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("customer");
    const o = await run<{ id: string } | null>(db().from("orders").select("id").eq("id", z.uuid().parse(orderId)).eq("customer_id", me.id).maybeSingle());
    if (!o) throw new AppError("ORDER_NOT_FOUND");
    const items = await run<{ offer_id: string; qty: number }[]>(db().from("order_items").select("offer_id,qty").eq("order_id", o.id));
    const were = await run<{ id: string; material_id: string }[]>(db().from("offers").select("id,material_id").in("id", items.map((i) => i.offer_id)));
    const now = await run<PublicOffer[]>(db().from("public_offers").select("*").in("material_id", were.map((x) => x.material_id)).eq("in_stock", true).order("sell_price"));
    let missing = 0, moved = 0;
    const lines = items.flatMap((i) => {
      const material = were.find((x) => x.id === i.offer_id)?.material_id, same = now.find((x) => x.id === i.offer_id), n = same ?? now.find((x) => x.material_id === material);
      if (!n) { missing++; return []; }
      if (!same) moved++;
      return [{ offerId: n.id, qty: Math.max(Number(i.qty), Number(n.min_qty)) }];
    });
    if (!lines.length) throw new AppError("NOTHING_AVAILABLE");
    const { t } = await getT();
    return { ok: true, message: missing ? t("again_missing", { n: missing }) : moved ? t("again_moved", { n: moved }) : t("again_done"), data: lines };
  });
}

export type Checkout = Awaited<ReturnType<typeof openPayment>>;

const orderSchema = z.object({
  supplier_id: z.uuid(),
  items: z.array(z.object({ offer_id: z.uuid(), qty: z.number().positive() })).min(1).max(50),
  expected_total: z.number().int().positive(), expected_discount: z.number().int().nonnegative().optional(),
  idempotency_key: z.uuid(),
  payment_mode: z.enum(["full", "cod"], "v_choose"),
  delivery_type: z.enum(["normal", "urgent"], "v_choose"),
  pay_now: f.rupees(),
  contact_name: f.text(80, 2), contact_phone: f.phone, address: f.text(300, 8), landmark: f.optional(120), pincode: f.pincode,
  note: f.optional(500), buyer_gstin: f.gstin,
  deliver_on: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/, "v_day").default(""), deliver_slot: z.enum(["", "morning", "afternoon", "evening"], "v_choose").default(""),
  quote_id: z.uuid().optional(), site_id: z.uuid().optional(),
});

/** The offer this order would get, for checkout. place_order() works it out again, so this is never trusted for the price. */
export async function previewOffer(input: Record<string, unknown>): Promise<Deal> {
  const me = await assertRole("customer"), str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 300) : "");
  const v = orderSchema.pick({ supplier_id: true, items: true, delivery_type: true }).parse(input);
  return rpc<Deal>("preview_offer", { p_customer: me.id, p: { ...v, contact_phone: cleanPhone(str(input.contact_phone)) ?? "", address: str(input.address), pincode: str(input.pincode) } });
}

export async function placeOrder(input: Record<string, unknown>): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("customer");
    const { quote_id, site_id, ...v } = orderSchema.parse(input);
    await limit("order", 20, 3600, me.id);
    const orderId = quote_id ? await rpc<string>("place_bulk_order", { p_customer: me.id, p: { ...v, quote_id } }) : await rpc<string>("place_order", { p_customer: me.id, p: v });
    if (site_id) after(async () => { // only for the expense report, so a failure never touches the order
      const own = await db().from("client_sites").select("id").eq("id", site_id).eq("customer_id", me.id).maybeSingle();
      if (own.data) await db().from("orders").update({ site_id }).eq("id", orderId).eq("customer_id", me.id);
    });
    let checkout: Checkout | null = null, problem = "";
    try { checkout = await openPayment(orderId, me.id); } catch (e) {
      if (!(e instanceof AppError)) console.error("Could not open payment", e);
      problem = (await getT()).t(e instanceof AppError && e.code === "PAYMENTS_OFF" ? "err_PAYMENTS_OFF" : "err_PAYMENT_OPEN");
    }
    return { ok: true, message: problem || undefined, data: { orderId, checkout } };
  });
}
export async function startPayment(orderId: string): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("customer");
    await limit("pay", 30, 3600, me.id);
    return { ok: true, data: { orderId, checkout: await openPayment(orderId, me.id) } };
  });
}
export async function finishPayment(r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("customer");
    const v = z.object({ razorpay_order_id: z.string().max(60), razorpay_payment_id: z.string().max(60), razorpay_signature: z.string().max(200) }).parse(r);
    if (!checkoutSignatureOk(v.razorpay_order_id, v.razorpay_payment_id, v.razorpay_signature)) throw new AppError("PAYMENT_NOT_DONE");
    const done = await confirmPayment(v.razorpay_payment_id);
    return { ok: true, message: (await getT()).t("payment_received"), redirect: `/orders/${done.order_id}` };
  });
}

export async function cancelOrder(orderId: string): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("customer");
    const before = await run<{ status: string } | null>(db().from("orders").select("status").eq("id", orderId).eq("customer_id", me.id).maybeSingle());
    await rpc("transition_order", { p_order: orderId, p_actor: me.id, p_to: "cancelled", p_note: "" });
    if (before?.status === "placed") after(() => notifyOrder(orderId, "cancelled", ["admin", "supplier"]));
    if (before?.status === "rejected") after(() => notifyOrder(orderId, "cancelled", ["admin"]));
    return { ok: true, message: (await getT()).t("order_cancelled_done") };
  });
}

/** Supplier or admin moves an order forward, or refuses it. */
export async function moveOrder(orderId: string, to: "accepted" | "rejected" | "dispatched" | "delivered" | "cancelled", fd?: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("supplier", "admin");
    const step = z.enum(["accepted", "rejected", "dispatched", "delivered", "cancelled"]).parse(to);
    const note = String(fd?.get("note") ?? "").trim().slice(0, 300);
    const trip = step === "dispatched" ? parse(z.object({ vehicle: f.text(20, 4), driver: f.optional(60), driver_phone: f.phone }), fd ?? new FormData()) : null;
    const before = step === "cancelled" ? await run<{ status: string; placed_at: string | null } | null>(db().from("orders").select("status,placed_at").eq("id", orderId).maybeSingle()) : null;
    const r = await rpc<{ error?: string }>("transition_order", {
      p_order: orderId, p_actor: me.id, p_to: step, p_note: note,
      p_code: String(fd?.get("code") ?? "").trim() || null, p_cash_by: String(fd?.get("cash_by") ?? "") || null,
      p_vehicle: trip?.vehicle ?? null, p_driver: trip?.driver ?? null, p_driver_phone: trip?.driver_phone ?? null,
    });
    if (r.error) throw new AppError(r.error);
    after(async () => {
      if (step === "rejected") await Promise.all([notifyOrder(orderId, "rejected", ["admin"]), notifyOrder(orderId, "rejected_client", ["customer"])]);
      else if (step === "cancelled") {
        await notifyOrder(orderId, "cancelled_client", ["customer"]);
        // An unpaid order never reached the supplier, and a refused one is no longer theirs.
        if (before?.placed_at && before.status !== "rejected") await notifyOrder(orderId, "cancelled", ["supplier"]);
      }
      else if (step === "delivered") await Promise.all([notifyOrder(orderId, "delivered_client", ["customer"]), notifyOrder(orderId, "delivered", [me.role === "admin" ? "supplier" : "admin"])]);
      else {
        await notifyOrder(orderId, step, ["customer"]);
        if (step === "accepted" && me.role === "supplier") await notifyOrder(orderId, "accepted_admin", ["admin"]);
      }
      if (step === "delivered") {
        await savedInvoice(orderId).catch((e) => console.error("Invoice not saved yet", e)); // the link makes it again if this fails
        await sendInvoice(orderId);
      }
    });
    const { t } = await getT();
    return { ok: true, message: t(`moved_${step}`) };
  });
}

export async function refund(orderId: string): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("admin");
    await refundOrder(z.uuid().parse(orderId), me.id);
    return { ok: true, message: (await getT()).t("refund_started") };
  });
}
export async function resendInvoice(orderId: string): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("admin");
    if (!(await sendInvoice(z.uuid().parse(orderId)))) throw new AppError("WHATSAPP_FAILED");
    return { ok: true, message: (await getT()).t("invoice_sent") };
  });
}

export async function addReview(orderId: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await getProfile();
    if (!me) throw new AppError("SIGN_IN_FIRST");
    const v = parse(z.object({ rating: z.preprocess(Number, z.number("v_rating").int().min(1, "v_rating").max(5, "v_rating")), comment: f.optional(1000) }), fd);
    await rpc("add_review", { p_order: orderId, p_customer: me.id, p_rating: v.rating, p_comment: v.comment });
    return { ok: true, message: (await getT()).t("review_thanks") };
  });
}

/** Delivery photo or weighbridge slip, added by the supplier or the admin while delivering or afterwards. */
export async function addProof(orderId: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("supplier", "admin");
    const { kind } = parse(z.object({ kind: z.enum(["photo", "slip"], "v_choose") }), fd);
    let q = db().from("orders").select("id,status").eq("id", z.uuid().parse(orderId));
    if (me.role === "supplier") q = q.eq("supplier_id", me.supplier_id!);
    const o = await run<{ id: string; status: string } | null>(q.maybeSingle());
    if (!o) throw new AppError("ORDER_NOT_FOUND");
    if (!["dispatched", "delivered"].includes(o.status)) throw new AppError("STATUS_CHANGED");
    const count = (await run<{ id: string }[]>(db().from("order_proofs").select("id").eq("order_id", o.id))).length;
    if (count >= 6) throw new AppError("PROOF_LIMIT");
    const file = fd.get("file");
    if (!(file instanceof File) || !file.size) throw new AppError("PHOTO_MISSING");
    await run(db().from("order_proofs").insert({ order_id: o.id, kind, path: await storePhoto("proofs", file, `${o.id}/`), created_by: me.id }));
    return { ok: true, message: (await getT()).t("proof_added") };
  });
}
