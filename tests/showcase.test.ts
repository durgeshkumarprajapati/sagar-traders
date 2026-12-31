import { expect, it } from "vitest";
import { pickSlides } from "../src/lib/showcase";
import type { PublicOffer } from "../src/lib/types";
const o = (id: string, supplier_id: string, material_id: string, image_url = "", in_stock = true, category_slug = "cement") => ({ id, supplier_id, material_id, image_url, in_stock, category_slug, sell_price: 100, min_qty: 1 }) as PublicOffer;
it("shows photos first, each material once, suppliers in turn, and nothing out of stock", () => {
  const r = pickSlides([o("1", "A", "m1"), o("2", "A", "m2", "x.jpg"), o("3", "A", "m3"), o("4", "B", "m1"), o("5", "B", "m4"), o("6", "C", "m5", "", false)]);
  expect(r[0].id).toBe("2"); expect(r.slice(0, 2).map((x) => x.supplier_id).sort()).toEqual(["A", "B"]); expect(new Set(r.map((x) => x.material_id)).size).toBe(r.length); expect(r.some((x) => x.supplier_id === "C")).toBe(false);
  expect(pickSlides(Array.from({ length: 30 }, (_, i) => o(`${i}`, `S${i % 3}`, `m${i}`)))).toHaveLength(10); expect(pickSlides([])).toEqual([]);
});
