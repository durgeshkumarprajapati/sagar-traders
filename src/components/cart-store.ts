"use client";
import { useSyncExternalStore } from "react";

export type CartLine = { offerId: string; qty: number };
const KEY = "sagar-cart", EMPTY: CartLine[] = [];
let cache: CartLine[] | null = null;
const listeners = new Set<() => void>();

function read(): CartLine[] {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(v) ? v.filter((x) => typeof x?.offerId === "string" && x.qty > 0) : [];
  } catch { cache = []; }
  return cache!;
}
function write(next: CartLine[]) {
  cache = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: cart lasts until the tab closes */ }
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  const other = (e: StorageEvent) => { if (e.key === KEY) { cache = null; f(); } };
  listeners.add(f); window.addEventListener("storage", other);
  return () => { listeners.delete(f); window.removeEventListener("storage", other); };
};
export const useCart = () => useSyncExternalStore(subscribe, read, () => EMPTY);
export const cart = {
  add: (offerId: string, qty: number) => {
    const c = read(), had = c.find((x) => x.offerId === offerId);
    write(had ? c.map((x) => (x === had ? { offerId, qty: x.qty + qty } : x)) : [...c, { offerId, qty }]);
  },
  /** Puts these in with exactly these quantities. Anything else in the cart stays. */
  put: (lines: CartLine[]) => write([...read().filter((x) => !lines.some((y) => y.offerId === x.offerId)), ...lines]),
  set: (offerId: string, qty: number) => write(read().map((x) => (x.offerId === offerId ? { offerId, qty } : x))),
  remove: (ids: string[]) => write(read().filter((x) => !ids.includes(x.offerId))),
};
