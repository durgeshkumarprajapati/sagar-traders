import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env, live } from "./env";
import { AppError, db, rpc, run } from "./db";
import { notifyNewOrder, notifyOrder } from "./notify";

type RzpPayment = { id: string; order_id: string; status: string; amount: number; method: string; fee: number | null };

async function api<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  if (!live.razorpay()) throw new AppError("PAYMENTS_OFF");
  const res = await fetch(env.razorpay.base + path, {
    method: init.method ?? "GET",
    headers: {
      Authorization: "Basic " + Buffer.from(`${env.razorpay.keyId}:${env.razorpay.keySecret}`).toString("base64"),
      "Content-Type": "application/json",
      ...init.headers,
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`Razorpay ${res.status}: ${json?.error?.description ?? "unknown"}`), { status: res.status });
  return json as T;
}

const matches = (body: string, secret: string, given: string) => {
  const a = Buffer.from(createHmac("sha256", secret).update(body).digest("hex"));
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
};
export const checkoutSignatureOk = (orderId: string, paymentId: string, sig: string) => matches(`${orderId}|${paymentId}`, env.razorpay.keySecret, sig);
export const webhookSignatureOk = (raw: string, sig: string) => !!env.razorpay.webhookSecret && matches(raw, env.razorpay.webhookSecret, sig);

type Next = { kind: string; amount: number; order_no: string; contact_name: string; contact_phone: string; rzp_order_id: string | null };

/** Opens (or reopens) the Razorpay order for whatever this client owes next. */
export async function openPayment(orderId: string, customerId: string) {
  if (!live.razorpay()) throw new AppError("PAYMENTS_OFF");
  const next = await rpc<Next>("next_payment", { p_order: orderId, p_customer: customerId });
  let rzpOrder = next.rzp_order_id;
  if (!rzpOrder) {
    const o = await api<{ id: string }>("/v1/orders", {
      method: "POST",
      body: { amount: next.amount, currency: "INR", receipt: next.order_no, payment_capture: 1, notes: { order_no: next.order_no, kind: next.kind } },
    });
    const { error } = await db().from("payments").insert({ order_id: orderId, kind: next.kind, amount: next.amount, rzp_order_id: o.id });
    if (error?.code === "23505") rzpOrder = (await rpc<Next>("next_payment", { p_order: orderId, p_customer: customerId })).rzp_order_id;
    else if (error) throw new Error(error.message);
    else rzpOrder = o.id;
  }
  return { key: env.razorpay.keyId, rzpOrderId: rzpOrder!, amount: next.amount, orderNo: next.order_no, name: next.contact_name, phone: next.contact_phone };
}

/** Records a payment after confirming its real state with Razorpay. Safe to call repeatedly. */
export async function confirmPayment(paymentId: string) {
  let p = await api<RzpPayment>(`/v1/payments/${encodeURIComponent(paymentId)}`);
  if (p.status === "authorized") {
    p = await api<RzpPayment>(`/v1/payments/${p.id}/capture`, { method: "POST", body: { amount: p.amount, currency: "INR" } });
  }
  if (p.status !== "captured") throw new AppError("PAYMENT_NOT_DONE");
  const r = await rpc<{ order_id: string; first_time: boolean; newly_placed: boolean }>("record_payment", {
    p_rzp_order: p.order_id, p_rzp_payment: p.id, p_amount: p.amount, p_method: p.method, p_fee: p.fee ?? 0,
  });
  if (r.newly_placed) await notifyNewOrder(r.order_id);
  else if (r.first_time) await notifyOrder(r.order_id, "balance_paid", ["admin", "supplier"]);
  return r;
}

export async function refundOrder(orderId: string, adminId: string) {
  if (!live.razorpay()) throw new AppError("PAYMENTS_OFF");
  const list = await rpc<{ id: string; amount: number; rzp_payment_id: string }[]>("begin_refund", { p_order: orderId, p_admin: adminId });
  if (!list.length) throw new AppError("NOTHING_TO_REFUND");
  for (const r of list) {
    try {
      const done = await api<{ id: string; status: string }>(`/v1/payments/${r.rzp_payment_id}/refund`, {
        method: "POST", body: { amount: r.amount, notes: { refund: r.id } }, headers: { "X-Refund-Idempotency": r.id },
      });
      if (done.status === "failed") await rpc("finish_refund", { p_refund: r.id, p_ok: false, p_rzp_refund: done.id });
      else if (done.status === "processed") await rpc("finish_refund", { p_refund: r.id, p_ok: true, p_rzp_refund: done.id });
      else await run(db().from("refunds").update({ rzp_refund_id: done.id }).eq("id", r.id)); // webhook finishes it
    } catch (e) {
      console.error("Refund failed", r.id, e);
      const status = (e as { status?: number }).status ?? 0;
      // A clear "no" releases the money. A timeout or server fault stays pending, so the retry reuses the same key.
      if (status >= 400 && status < 500 && status !== 409 && status !== 429) await rpc("finish_refund", { p_refund: r.id, p_ok: false, p_rzp_refund: null });
      throw new AppError("REFUND_FAILED");
    }
  }
  await notifyOrder(orderId, "refund_sent", ["customer"]);
}

export async function finishRefundFromWebhook(rzpRefundId: string, refundNote: string | undefined, ok: boolean) {
  const q = db().from("refunds").select("id");
  const row = await run<{ id: string } | null>((refundNote && /^[0-9a-f-]{36}$/.test(refundNote) ? q.eq("id", refundNote) : q.eq("rzp_refund_id", rzpRefundId)).maybeSingle());
  if (row) await rpc("finish_refund", { p_refund: row.id, p_ok: ok, p_rzp_refund: rzpRefundId });
}
