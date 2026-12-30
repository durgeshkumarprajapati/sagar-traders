import "server-only";
import { notFound } from "next/navigation";
import { db, run } from "./db";
import type { OrderEvent, OrderItem, OrderRow, Payment, Problem, Proof } from "./types";

export type Refused = { id: number; at: string; reason: string; order: Pick<OrderRow, "id" | "order_no" | "delivery_type" | "pincode">; items: Pick<OrderItem, "name_en" | "name_hi" | "qty" | "unit">[] };
/** Orders this supplier refused, also after they went to someone else. Leaves out the client's details and any amounts, which now belong to the new supplier. */
export async function refusedBy(supplierId: string): Promise<Refused[]> {
  const people = await run<{ id: string }[]>(db().from("profiles").select("id").eq("supplier_id", supplierId));
  if (!people.length) return [];
  const events = await run<{ id: number; order_id: string; note: string; created_at: string }[]>(
    db().from("order_events").select("id,order_id,note,created_at").eq("status", "rejected").in("actor_id", people.map((p) => p.id)).order("id", { ascending: false }).limit(100));
  if (!events.length) return [];
  const ids = [...new Set(events.map((e) => e.order_id))];
  const [orders, items] = await Promise.all([
    run<Refused["order"][]>(db().from("orders").select("id,order_no,delivery_type,pincode").in("id", ids)),
    run<(Refused["items"][number] & { order_id: string })[]>(db().from("order_items").select("order_id,name_en,name_hi,qty,unit").in("order_id", ids).order("name_en"))]);
  return events.flatMap((e) => { const order = orders.find((o) => o.id === e.order_id); return order ? [{ id: e.id, at: e.created_at, reason: e.note, order, items: items.filter((i) => i.order_id === e.order_id) }] : []; });
}

/** One order with everything its page needs. `who` limits it to the person allowed to see it. */
export async function loadOrder(id: string, who: { customer_id: string } | { supplier_id: string } | null) {
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let q = db().from("order_list").select("*").eq("id", id);
  for (const [k, v] of Object.entries(who ?? {})) q = q.eq(k, v);
  // All asked together. Nothing is given back unless the order belongs to this person.
  const [o, items, events, payments, proofs, problems] = await Promise.all([
    run<OrderRow | null>(q.maybeSingle()),
    run<OrderItem[]>(db().from("order_items").select("*").eq("order_id", id).order("name_en")),
    run<OrderEvent[]>(db().from("order_events").select("*").eq("order_id", id).order("id")),
    run<Payment[]>(db().from("payments").select("*").eq("order_id", id).order("created_at")),
    run<Proof[]>(db().from("order_proofs").select("id,kind,created_at").eq("order_id", id).order("created_at")),
    problemsOf(id),
  ]);
  if (!o) notFound();
  return { o, items, events, payments, proofs, problems };
}

/** Problems reported on an order. An order page always opens, so a failure here only leaves this part out. */
async function problemsOf(orderId: string): Promise<Problem[]> {
  const { data, error } = await db().from("order_problems").select("*").eq("order_id", orderId).order("created_at", { ascending: false });
  if (error) console.error("Problems not loaded", error.message);
  return (data as Problem[] | null) ?? [];
}
/** The same rule as report_problem() in the database: on the way, or delivered less than 24 hours ago, and nothing already open. */
export const canReport = (o: Pick<OrderRow, "status" | "delivered_at">, list: Problem[]) =>
  !list.some((p) => p.status === "open") && (o.status === "dispatched" || (o.status === "delivered" && !!o.delivered_at && Date.now() - Date.parse(o.delivered_at) < 864e5));
