import "server-only";
import { rpc } from "./db";
import type { Spent } from "./types";

/** An order with no saved site is grouped by its own address. */
export const siteKey = (o: Spent) => o.site_id ?? `${o.address}, ${o.pincode}`.replace(/\s+/g, " ").toLowerCase();
export const siteName = (o: Spent) => o.site_label ?? `${o.address}, ${o.pincode}`.replace(/\s+/g, " ");

export async function loadSpending(customerId: string, from: string, to: string, site: string) {
  const all = await rpc<Spent[]>("client_spending", { p_customer: customerId, p_from: from || null, p_to: to });
  const sites = [...new Map(all.map((o) => [siteKey(o), siteName(o)]))];
  return { sites, orders: site && sites.some(([k]) => k === site) ? all.filter((o) => siteKey(o) === site) : all };
}
/** Adds up amounts under a key, largest first. */
export function sumBy<X>(list: X[], key: (x: X) => string, value: (x: X) => number) {
  const m = new Map<string, { key: string; value: number; items: X[] }>();
  for (const x of list) { const k = key(x), s = m.get(k) ?? { key: k, value: 0, items: [] }; s.value += value(x); s.items.push(x); m.set(k, s); }
  return [...m.values()].sort((a, b) => b.value - a.value);
}
