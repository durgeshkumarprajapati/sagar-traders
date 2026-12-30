"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { cart } from "@/components/cart-store";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { amountFor, NEED_UNIT, plaster, slab, wall, type Kind, type Need } from "@/lib/calc";
import { lineTotal, money, qtyText } from "@/lib/format";
import { pick, unitFor } from "@/lib/i18n";
import type { PublicOffer } from "@/lib/types";

type Offer = Pick<PublicOffer, "id" | "material_id" | "supplier_id" | "name_en" | "name_hi" | "unit" | "category_slug" | "sell_price" | "min_qty" | "supplier_name" | "supplier_name_hi"> & { kind: Kind };
const JOBS = ["wall", "slab", "floor", "plaster"] as const;
type Job = (typeof JOBS)[number];
const START = { length: "20", height: "10", openings: "0", wallThick: "9", wallMix: "6", width: "15", slabThick: "5", floorThick: "4", slabMix: "M20", floorMix: "M15", area: "400", plasterThick: "12", plasterMix: "6" };
const num = (v: string, max: number) => (/^\d{1,6}(\.\d{1,2})?$/.test(v.trim()) && Number(v) <= max ? Number(v) : null);

function Num({ label, value, set, bad, hint }: { label: string; value: string; set: (v: string) => void; bad: string; hint?: string }) {
  const id = useId();
  return <div><label htmlFor={id} className="mb-1 block font-semibold">{label}</label><input id={id} className="input" inputMode="decimal" autoComplete="off" maxLength={9} value={value} onChange={(e) => set(e.target.value)} aria-invalid={!!bad} aria-describedby={bad || hint ? `${id}-h` : undefined} />{(bad || hint) && <p id={`${id}-h`} className={`mt-1 ${bad ? "font-semibold" : ""}`}>{bad || hint}</p>}</div>;
}
function Pick({ label, value, set, options, hint }: { label: string; value: string; set: (v: string) => void; options: [string, string][]; hint?: string }) {
  const id = useId();
  return <div><label htmlFor={id} className="mb-1 block font-semibold">{label}</label><select id={id} className="input" value={value} onChange={(e) => set(e.target.value)}>{options.map(([v, x]) => <option key={v} value={v}>{x}</option>)}</select>{hint && <p className="mt-1">{hint}</p>}</div>;
}

export function Calculator({ offers, buyer }: { offers: Offer[]; buyer: boolean }) {
  const { t, l } = useT(), toast = useToast(), router = useRouter();
  const [job, setJob] = useState<Job>("wall"), [v, setV] = useState(START), [chosen, setChosen] = useState<Partial<Record<Kind, string>>>({});
  const set = (k: keyof typeof START) => (x: string) => setV((s) => ({ ...s, [k]: x })), bad = (k: keyof typeof START, max: number, zero = false) => { const n = num(v[k], max); return n === null || (!zero && n === 0) ? t("calc_bad", { n: max }) : ""; };
  const f = (k: keyof typeof START, max: number) => num(v[k], max) ?? 0;

  let needs: Need[] = [];
  if (job === "wall" && !bad("length", 5000) && !bad("height", 100) && !bad("openings", 100000, true)) needs = wall({ length: f("length", 5000), height: f("height", 100), openings: f("openings", 100000), thickness: Number(v.wallThick), mix: Number(v.wallMix) });
  if ((job === "slab" || job === "floor") && !bad("length", 5000) && !bad("width", 5000)) needs = slab({ length: f("length", 5000), width: f("width", 5000), thickness: Number(job === "slab" ? v.slabThick : v.floorThick), mix: (job === "slab" ? v.slabMix : v.floorMix) as "M15" | "M20", steel: job === "slab" });
  if (job === "plaster" && !bad("area", 100000)) needs = plaster({ area: f("area", 100000), thickness: Number(v.plasterThick), mix: Number(v.plasterMix) });
  needs = needs.filter((n) => n.qty > 0);

  const rows = needs.map((n) => {
    const list = offers.filter((o) => o.kind === n.kind).map((o) => { const qty = amountFor(n.kind, n.qty, o); return { o, qty, cost: lineTotal(qty, o.sell_price) }; }).sort((a, b) => a.cost - b.cost);
    const want = chosen[n.kind], got = want === "none" ? undefined : (list.find((x) => x.o.id === want) ?? list[0]);
    return { n, list, got };
  });
  const got = rows.flatMap((r) => (r.got ? [r.got] : [])), total = got.reduce((n, x) => n + x.cost, 0), shops = new Set(got.map((x) => x.o.supplier_id)).size;
  const add = () => { cart.put(got.map((x) => ({ offerId: x.o.id, qty: x.qty }))); toast(t("calc_added", { n: got.length })); router.push("/cart"); };
  const mix = (n: string) => [n, `1 : ${n}`] as [string, string], inches = (...x: string[]) => x.map((n) => [n, t("calc_inch", { n })] as [string, string]);
  const concrete: [string, string][] = [["M20", t("calc_m20")], ["M15", t("calc_m15")]];

  return (
    <div className="grid gap-6 lg:grid-cols-[22rem_1fr] lg:items-start">
      <section className="panel">
        <fieldset><legend className="mb-2 text-xl font-bold">{t("calc_what")}</legend><div className="grid grid-cols-2 gap-2">{JOBS.map((j) => <label key={j} className={`flex cursor-pointer items-center gap-2 rounded-md border-2 px-3 py-2.5 font-semibold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-white ${job === j ? "border-white bg-deep" : "border-line"}`}><input type="radio" name="job" value={j} checked={job === j} onChange={() => setJob(j)} />{t(`job_${j}`)}</label>)}</div></fieldset>
        <div className="mt-5 grid grid-cols-2 items-start gap-4 [&>:only-child]:col-span-2">
          {job !== "plaster" && <Num label={t("calc_length")} value={v.length} set={set("length")} bad={bad("length", 5000)} />}
          {job === "wall" && <><Num label={t("calc_height")} value={v.height} set={set("height")} bad={bad("height", 100)} />
            <div className="col-span-2"><Num label={t("calc_openings")} value={v.openings} set={set("openings")} bad={bad("openings", 100000, true)} hint={t("calc_openings_hint")} /></div>
            <Pick label={t("calc_thick")} value={v.wallThick} set={set("wallThick")} options={inches("4.5", "9", "13.5")} /><Pick label={t("calc_mix_sand")} value={v.wallMix} set={set("wallMix")} options={[mix("4"), mix("5"), mix("6")]} /></>}
          {(job === "slab" || job === "floor") && <><Num label={t("calc_width")} value={v.width} set={set("width")} bad={bad("width", 5000)} />
            <Pick label={t("calc_thick")} value={job === "slab" ? v.slabThick : v.floorThick} set={set(job === "slab" ? "slabThick" : "floorThick")} options={job === "slab" ? inches("4", "4.5", "5", "6", "7", "8") : inches("3", "4", "5", "6")} /><Pick label={t("calc_mix")} value={job === "slab" ? v.slabMix : v.floorMix} set={set(job === "slab" ? "slabMix" : "floorMix")} options={concrete} /></>}
          {job === "plaster" && <><div className="col-span-2"><Num label={t("calc_area")} value={v.area} set={set("area")} bad={bad("area", 100000)} hint={t("calc_area_hint")} /></div>
            <Pick label={t("calc_thick")} value={v.plasterThick} set={set("plasterThick")} options={["12", "15", "20"].map((n) => [n, t("calc_mm", { n })])} /><Pick label={t("calc_mix_sand")} value={v.plasterMix} set={set("plasterMix")} options={[mix("4"), mix("5"), mix("6")]} /></>}
        </div>
      </section>
      <section aria-live="polite" className="min-w-0">
        <h2 className="mb-3">{t("calc_need")}</h2>
        {!needs.length ? <p className="panel">{t("calc_fill")}</p> : <ul className="space-y-3">{rows.map(({ n, list, got: g }) => (
          <li key={n.kind} className="panel">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4"><h3>{t(`need_${n.kind}`)}</h3><span className="rate text-3xl">{qtyText(n.qty)} <span className="text-lg">{unitFor(t, NEED_UNIT[n.kind], n.qty)}</span></span></div>
            {buyer && (list.length ? <div className="mt-3 border-t border-line pt-3">
              <Pick label={t("calc_choose", { name: t(`need_${n.kind}`) })} value={g?.o.id ?? "none"} set={(x) => setChosen((s) => ({ ...s, [n.kind]: x }))} options={[...list.map((x) => [x.o.id, `${pick(l, x.o.name_en, x.o.name_hi)}, ${pick(l, x.o.supplier_name, x.o.supplier_name_hi)}, ${money(x.cost)}`] as [string, string]), ["none", t("calc_none")]]} />
              {g && <p className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4"><span>{qtyText(g.qty)} {unitFor(t, g.o.unit, g.qty)} × {money(g.o.sell_price)}, <Link className="link" href={`/material/${g.o.material_id}`}>{pick(l, g.o.supplier_name, g.o.supplier_name_hi)}</Link></span><b className="rate text-xl">{money(g.cost)}</b></p>}
              {g && g.qty > amountFor(n.kind, n.qty, { ...g.o, min_qty: 0 }) && <p className="mt-1 font-semibold">{t("calc_min", { n: `${qtyText(amountFor(n.kind, n.qty, { ...g.o, min_qty: 0 }))} ${unitFor(t, g.o.unit, 2)}`, m: qtyText(g.o.min_qty) })}</p>}
            </div> : <p className="mt-2">{t("calc_no_seller")}</p>)}
          </li>))}</ul>}
        {got.length > 0 && <div className="panel mt-4 border-2 border-white"><p className="flex flex-wrap items-baseline justify-between gap-x-4 text-xl font-bold"><span>{t("material_total")}</span><span className="rate">{money(total)}</span></p><p className="mt-1">{t("calc_delivery_extra")}{shops > 1 && ` ${t("calc_shops", { n: shops })}`}</p><button type="button" className="btn btn-main mt-4 w-full text-lg" onClick={add}>{t("add_to_cart")}</button></div>}
        <p className="mt-4 max-w-prose">{t("calc_note")}{job === "slab" && ` ${t("calc_note_slab")}`}</p>
      </section>
    </div>
  );
}
