import { describe, expect, it } from "vitest";
import { amountFor, kindOf, plaster, slab, wall, type Need } from "../src/lib/calc";
import { xlsx } from "../src/lib/xlsx";

const of = (n: Need[]) => Object.fromEntries(n.map((x) => [x.kind, x.qty]));
const near = (got: number, want: number, share = 0.15) => { expect(got).toBeGreaterThan(want * (1 - share)); expect(got).toBeLessThan(want * (1 + share)); };

describe("material calculator", () => {
  it("counts bricks close to 500 per cubic metre before waste", () => {
    const m3 = 100 * 0.092903 * 9 * 0.0254; // 10 x 10 ft, 9 inch
    near(of(wall({ length: 10, height: 10, openings: 0, thickness: 9, mix: 6 })).brick, m3 * 500);
  });
  it("leaves out doors and windows, and needs half for a half-brick wall", () => {
    const full = of(wall({ length: 20, height: 10, openings: 0, thickness: 9, mix: 6 })), half = of(wall({ length: 20, height: 10, openings: 0, thickness: 4.5, mix: 6 })), open = of(wall({ length: 20, height: 10, openings: 100, thickness: 9, mix: 6 }));
    near(half.brick, full.brick / 2, 0.02); near(open.brick, full.brick / 2, 0.02);
    expect(of(wall({ length: 10, height: 10, openings: 500, thickness: 9, mix: 6 })).brick).toBe(0);
  });
  it("gives the usual M20 slab figures per cubic metre: 8 bags, 15 cft sand, 30 cft stone, 80 kg steel", () => {
    const n = of(slab({ length: 100, width: 100, thickness: 5, mix: "M20", steel: true })), m3 = 10000 * 0.092903 * 5 * 0.0254;
    near(n.cement, m3 * 8.06, 0.03); near(n.sand, m3 * 14.8, 0.03); near(n.stone, m3 * 29.7, 0.03); near(n.steel, m3 * 80, 0.01);
    expect(of(slab({ length: 10, width: 10, thickness: 4, mix: "M15", steel: false })).steel).toBeUndefined();
  });
  it("needs more cement for a richer plaster", () => {
    const a = of(plaster({ area: 1000, thickness: 12, mix: 6 })), b = of(plaster({ area: 1000, thickness: 12, mix: 4 }));
    expect(b.cement).toBeGreaterThan(a.cement); near(a.cement, 7.5, 0.2);
  });
  it("matches materials on sale and changes units", () => {
    const m = (category_slug: string, name_en: string, unit: string, min_qty = 1) => ({ category_slug, name_en, unit, min_qty });
    expect(kindOf(m("sand", "River sand", "cft"))).toBe("sand"); expect(kindOf(m("sand", "Crushed stone 20 mm", "cft"))).toBe("stone"); expect(kindOf(m("sand", "Gitti 40 mm", "brass"))).toBe("stone");
    expect(kindOf(m("cement", "White cement 5 kg", "bag"))).toBeNull(); expect(kindOf(m("sand", "River sand", "truck"))).toBeNull(); expect(kindOf(m("steel", "Binding wire", "kg"))).toBeNull(); expect(kindOf(m("bricks", "Fly ash brick", "piece"))).toBe("brick");
    expect(amountFor("sand", 250, m("sand", "River sand", "brass"))).toBe(2.5); expect(amountFor("steel", 1234, m("steel", "TMT", "tonne"))).toBe(1.24);
    expect(amountFor("cement", 10, m("cement", "X cement 25 kg", "bag"))).toBe(20); expect(amountFor("cement", 3, m("cement", "UltraTech PPC cement 50 kg", "bag", 20))).toBe(20);
  });
});
describe("Excel file", () => {
  it("is a zip that starts and ends as Excel expects", () => {
    const b = xlsx([{ name: "A", widths: [10], rows: [["=1+1", 2, { money: 12345 }, { date: "2026-12-30" }]] }]);
    expect(b.subarray(0, 4).toString("latin1")).toBe("PK\x03\x04"); expect(b.subarray(-22, -18).toString("latin1")).toBe("PK\x05\x06");
  });
});
