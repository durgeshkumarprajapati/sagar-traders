import "server-only";
import * as webpush from "web-push";
import { env, live } from "./env";
import { db, run } from "./db";
import { pick, translator, unitFor, type Key, type Params } from "./i18n";
import { money, qtyText } from "./format";
import type { Locale, OfferRequest, OrderItem, OrderRow, Role } from "./types";

export type NoteKind =
  | "new_order" | "new_order_urgent" | "balance_paid" | "accepted" | "dispatched" | "delivered" | "rejected" | "cancelled"
  | "accepted_admin" | "rejected_client" | "delivered_client" | "cancelled_client" | "reassigned" | "taken_back" | "refund_sent" | "settled" | "settle_reminder" | "offer_request" | "offer_approved" | "offer_rejected" | "push_test";

type Person = { id: string; locale: Locale };

/** Saves an in-app notification for each person and sends a push to all their devices. Never throws. */
export async function notify(people: Person[], kind: NoteKind, params: Params | ((l: Locale) => Params), url: string) {
  const own = (l: Locale) => (typeof params === "function" ? params(l) : params);
  if (!people.length) return;
  try {
    const saved = await run<{ id: number; user_id: string }[]>(db().from("notifications").insert(people.map((p) => ({ user_id: p.id, kind, params: own(p.locale), url }))).select("id,user_id"));
    if (!live.push()) return;
    webpush.setVapidDetails(env.vapid.subject, env.vapid.publicKey, env.vapid.privateKey);
    const subs = await run<{ endpoint: string; user_id: string; p256dh: string; auth: string }[]>(
      db().from("push_subscriptions").select("*").in("user_id", people.map((p) => p.id)));
    const locale = new Map(people.map((p) => [p.id, p.locale])), note = new Map(saved.map((x) => [x.user_id, x.id]));
    await Promise.all(subs.map(async (s) => {
      const l = locale.get(s.user_id) ?? "en", t = translator(l), params = own(l);
      const payload = JSON.stringify({ title: t(`n_${kind}_title` as Key, params), body: t(`n_${kind}_body` as Key, params), url: `${url}?n=${note.get(s.user_id) ?? ""}`, tag: `${kind}-${params.no ?? ""}` });
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: "high", timeout: 10000 });
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db().from("push_subscriptions").delete().eq("endpoint", s.endpoint);
        else console.error("Push failed", code, (e as Error).message);
      }
    }));
  } catch (e) {
    console.error("Notify failed", kind, e);
  }
}

const by = (col: string, val: string) =>
  run<Person[]>(db().from("profiles").select("id,locale").eq(col, val).eq("is_active", true));

/** Order details for a message, in the reader's language: material with quantity, and how it is being paid. */
async function describe(orderId: string) {
  const [o, items] = await Promise.all([
    run<OrderRow>(db().from("order_list").select("*").eq("id", orderId).single()),
    run<OrderItem[]>(db().from("order_items").select("*").eq("order_id", orderId).order("name_en")),
  ]);
  const params = (l: Locale): Params => {
    const t = translator(l), due = Math.max(o.total - (o.paid - o.refunded), 0);
    return {
      no: o.order_no, customer: o.contact_name, phone: o.contact_phone, supplier: pick(l, o.supplier_name, o.supplier_name_hi),
      items: items.map((i) => `${pick(l, i.name_en, i.name_hi)}, ${qtyText(i.qty)} ${unitFor(t, i.unit, i.qty)}`).join("; "),
      pay: due ? t("n_pay_cod", { paid: money(o.paid - o.refunded), due: money(due) }) : t("n_pay_full"),
      total: money(o.total), due: money(due), pincode: o.pincode, reason: o.cancel_reason,
      vehicle: o.vehicle_no, driver: [o.driver_name, o.driver_phone].filter(Boolean).join(" "),
    };
  };
  return { o, params };
}

export async function notifyOrder(orderId: string, kind: NoteKind, to: Role[]) {
  try {
    const { o, params } = await describe(orderId);
    await Promise.all(to.map(async (role) => {
      const people = role === "customer" ? [{ id: o.customer_id, locale: o.customer_locale }]
        : role === "supplier" ? await by("supplier_id", o.supplier_id) : await by("role", "admin");
      await notify(people, kind, params, role === "customer" ? `/orders/${o.id}` : `/${role}/orders/${o.id}`);
    }));
  } catch (e) {
    console.error("Notify failed", kind, e);
  }
}

export async function notifyNewOrder(orderId: string, to: Role[] = ["admin", "supplier"]) {
  const o = await run<{ delivery_type: string }>(db().from("orders").select("delivery_type").eq("id", orderId).single());
  await notifyOrder(orderId, o.delivery_type === "urgent" ? "new_order_urgent" : "new_order", to);
}
/** Tells the previous supplier not to deliver an order that has moved to someone else. */
export async function notifyTakenBack(orderId: string, supplierId: string) {
  try { await notify(await supplierUsers(supplierId), "taken_back", (await describe(orderId)).params, "/supplier"); } catch (e) { console.error("Notify failed", e); }
}
export const countUnread = async (userId: string) =>
  (await db().from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("read_at", null)).count ?? 0;
export const admins = () => by("role", "admin");
export const supplierUsers = (id: string) => by("supplier_id", id);

/** A supplier's product or rate: tells the admin it is waiting, or tells the supplier the answer. */
export async function notifyRequest(requestId: string, kind: "offer_request" | "offer_approved" | "offer_rejected") {
  try {
    const r = await run<OfferRequest>(db().from("offer_request_list").select("*").eq("id", requestId).single());
    const params = (l: Locale): Params => ({
      product: pick(l, r.name_en, r.name_hi), supplier: pick(l, r.supplier_name, r.supplier_name_hi), reason: r.reason,
      rate: `${money(r.supplier_rate)} ${translator(l)("per_unit", { unit: translator(l)(`u_${r.unit}` as Key) })}`, no: r.id.slice(0, 8), // "no" keeps each alert separate
    });
    if (kind === "offer_request") await notify(await admins(), kind, params, "/admin/requests");
    else await notify(await supplierUsers(r.supplier_id), kind, params, "/supplier/rates");
  } catch (e) {
    console.error("Notify failed", kind, e);
  }
}
