import type { PublicOffer } from "./types";

export type Slide = Pick<PublicOffer, "id" | "material_id" | "supplier_id" | "name_en" | "name_hi" | "unit" | "image_url" | "category_slug" | "sell_price" | "supplier_name" | "supplier_name_hi" | "rating" | "review_count"> & { min_qty: number };

/** Products for the home page: photos first, each material once, and suppliers taking turns so that everyone is seen. */
export function pickSlides(offers: PublicOffer[], max = 10): Slide[] {
  const bySupplier = new Map<string, PublicOffer[]>();
  for (const o of [...offers].sort((a, b) => Number(!!b.image_url) - Number(!!a.image_url) || a.sell_price - b.sell_price || a.id.localeCompare(b.id))) if (o.in_stock) bySupplier.set(o.supplier_id, [...(bySupplier.get(o.supplier_id) ?? []), o]);
  const out: PublicOffer[] = [], seen = new Set<string>(), kinds = new Map<string, number>();
  for (let more = true; more && out.length < max;) {
    more = false;
    for (const list of bySupplier.values()) {
      if (out.length >= max) break;
      const left = list.filter((o) => !seen.has(o.material_id));
      if (!left.length) continue;
      // Among equals, the category shown least so far, so the row is not all cement.
      const o = left.filter((x) => !!x.image_url === !!left[0].image_url).sort((a, b) => (kinds.get(a.category_slug) ?? 0) - (kinds.get(b.category_slug) ?? 0))[0];
      out.push(o); seen.add(o.material_id); kinds.set(o.category_slug, (kinds.get(o.category_slug) ?? 0) + 1); more = true;
    }
  }
  return out.map((o) => ({ id: o.id, material_id: o.material_id, supplier_id: o.supplier_id, name_en: o.name_en, name_hi: o.name_hi, unit: o.unit, image_url: o.image_url, category_slug: o.category_slug, sell_price: o.sell_price, min_qty: Number(o.min_qty), supplier_name: o.supplier_name, supplier_name_hi: o.supplier_name_hi, rating: o.rating, review_count: o.review_count }));
}
