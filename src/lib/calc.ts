/** Rough material needs for common site work, by the usual thumb rules. Sizes in feet and inches, answers in the units people buy. */
export type Kind = "brick" | "cement" | "sand" | "stone" | "steel";
export type Need = { kind: Kind; qty: number };
export const NEED_UNIT: Record<Kind, string> = { brick: "piece", cement: "bag", sand: "cft", stone: "cft", steel: "kg" };

const SQFT = 0.092903, INCH = 0.0254, CFT = 35.3147, BAGS = 1440 / 50; // m² in a sq ft, m in an inch, cft in a m³, 50 kg bags in a m³ of cement
const JOINT = 0.01; // 10 mm mortar
const up = (n: number, to = 1) => (n <= 1e-9 ? 0 : Math.ceil(n / to - 1e-9) * to);
const mortar = (wet: number, mix: number) => { const dry = wet * 1.33; return { cement: (dry / (1 + mix)) * BAGS, sand: ((dry * mix) / (1 + mix)) * CFT }; };

/** Brick 9 x 4 x 3 inch. 5% extra bricks for breakage. */
export function wall(o: { length: number; height: number; openings: number; thickness: number; mix: number }): Need[] {
  const volume = Math.max(o.length * o.height - o.openings, 0) * SQFT * o.thickness * INCH, [a, b, c] = [9 * INCH, 4 * INCH, 3 * INCH];
  const bricks = volume / ((a + JOINT) * (b + JOINT) * (c + JOINT)), m = mortar(volume - bricks * a * b * c, o.mix);
  return [{ kind: "brick", qty: up(bricks * 1.05, 10) }, { kind: "cement", qty: up(m.cement) }, { kind: "sand", qty: up(m.sand) }];
}
/** Concrete 1:1.5:3 (M20) or 1:2:4 (M15). A slab takes about 80 kg of steel per cubic metre; a plain floor takes none. */
export function slab(o: { length: number; width: number; thickness: number; mix: "M15" | "M20"; steel: boolean }): Need[] {
  const volume = o.length * o.width * SQFT * o.thickness * INCH, [c, s, g] = o.mix === "M20" ? [1, 1.5, 3] : [1, 2, 4], part = (volume * 1.54) / (c + s + g);
  return [{ kind: "cement", qty: up(part * c * BAGS) }, { kind: "sand", qty: up(part * s * CFT) }, { kind: "stone", qty: up(part * g * CFT) }, ...(o.steel ? [{ kind: "steel" as const, qty: up(volume * 80) }] : [])];
}
/** Plaster, with 20% extra for joints and uneven walls. */
export function plaster(o: { area: number; thickness: number; mix: number }): Need[] {
  const m = mortar(o.area * SQFT * (o.thickness / 1000) * 1.2, o.mix);
  return [{ kind: "cement", qty: up(m.cement) }, { kind: "sand", qty: up(m.sand) }];
}

type Sold = { category_slug: string; name_en: string; unit: string };
/** Which need a material on sale can fill. */
export function kindOf(m: Sold): Kind | null {
  const n = m.name_en.toLowerCase();
  if (m.category_slug === "cement") return m.unit === "bag" && !/white|putty|primer|adhesive|block/.test(n) ? "cement" : null;
  if (m.category_slug === "bricks") return m.unit === "piece" && !/block|paver|tile/.test(n) ? "brick" : null;
  if (m.category_slug === "steel") return ["kg", "quintal", "tonne"].includes(m.unit) && !/wire|mesh|binding/.test(n) ? "steel" : null;
  if (m.category_slug !== "sand" || !["cft", "brass"].includes(m.unit)) return null;
  return /stone|aggregate|gitt?i|grit|metal/.test(n) ? "stone" : /sand|ret\b|dust/.test(n) ? "sand" : null;
}
/** The need in the unit this material is sold in, never less than the supplier's minimum. */
export function amountFor(kind: Kind, qty: number, m: Sold & { min_qty: number }): number {
  const bag = Number(/(\d+)\s*kg/i.exec(m.name_en)?.[1] ?? 50), per: Record<string, number> = { bag: kind === "cement" ? bag / 50 : 1, brass: 100, quintal: 100, tonne: 1000 };
  const n = up(qty / (per[m.unit] || 1), ["brass", "quintal", "tonne"].includes(m.unit) ? 0.01 : 1);
  return Math.max(Math.round(n * 100) / 100, Number(m.min_qty));
}
