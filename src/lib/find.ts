import "server-only";
import { after } from "next/server";
import { headers } from "next/headers";
import { db, rpc } from "./db";
import { rank, type Entry } from "./search";
import type { MaterialHit } from "./types";

type Row = Entry & Omit<MaterialHit, "min_price" | "max_price"> & { min_price: number | null; max_price: number | null };
export type Found = { full: MaterialHit[]; close: MaterialHit[]; used: string; asked: boolean; category: string };

const hit = (r: Row): MaterialHit => ({ id: r.id, name_en: r.name_en, name_hi: r.name_hi, brand: r.brand, unit: r.unit, image_url: r.image_url, category_slug: r.category_slug, min_price: r.min_price ?? 0, max_price: r.max_price ?? 0, supplier_count: r.supplier_count, updated_at: r.updated_at, in_stock: r.in_stock });

/** Searches for what was typed or said. `others`: other ways the phone may have heard it. The first one with a real answer is used. */
export async function find(q: string, others: string[], category: string): Promise<Found> {
  const { data, error } = await db().rpc("search_catalogue");
  if (error) { // the new database step has not run yet: search the old way
    console.error("Smart search is off", error.message);
    return { full: await rpc<MaterialHit[]>("search_materials", { p_query: q, p_category: category || null, p_limit: 100 }), close: [], used: q, asked: true, category };
  }
  const list = (data as Row[]).filter((r) => !category || r.category_slug === category), all = [q, ...others];
  if (category && !all.some((x) => rank(x, list).full.length)) return find(q, others, ""); // "cement" asked while looking at sand: search everywhere
  const tries = all.map((used) => ({ used, ...rank(used, list) }));
  const best = tries.find((x) => x.full.some((r) => r.in_stock)) ?? tries.find((x) => x.full.length) ?? tries.find((x) => x.close.length) ?? tries[0];
  return { full: best.full.slice(0, 100).map(hit), close: best.close.slice(0, best.full.length ? 6 : 20).map(hit), used: best.used, asked: best.asked, category };
}

/** Remembers a search that did not go well, for the admin. Never slows or breaks the page. */
export async function noteMiss(found: Found, voice: boolean) {
  const kind = !found.asked || found.full.some((h) => h.in_stock) ? null : found.full.length ? "stock" : found.close.length ? "close" : "none";
  const query = found.used.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
  if (!kind || query.length < 2 || query.replace(/\D/g, "").length >= 6) return; // a phone number typed by mistake is not kept
  const who = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  after(async () => {
    const ok = await db().rpc("hit_rate_limit", { p_key: `miss:${who}`, p_max: 60, p_seconds: 3600 });
    if (ok.data) await db().rpc("log_search_miss", { p_query: query, p_kind: kind, p_voice: voice });
  });
}
