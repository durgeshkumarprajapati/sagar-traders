import { AnySupplier } from "./any-supplier";
import { reassignOrder } from "@/app/actions/admin";
import { ActionButton } from "@/components/form";
import { db, rpc, run } from "@/lib/db";
import { money } from "@/lib/format";
import { pick, type Key, type T } from "@/lib/i18n";
import type { Locale, OrderItem, OrderRow, ReassignOption, Supplier } from "@/lib/types";

/** Suppliers who have everything in this order at a listed rate, best margin first, then anyone else at a rate agreed by phone. */
export async function Reassign({ o, items, t, l }: { o: OrderRow; items: OrderItem[]; t: T; l: Locale }) {
  const [list, suppliers, mine] = await Promise.all([rpc<ReassignOption[]>("reassign_options", { p_order: o.id }),
    run<Supplier[]>(db().from("suppliers").select("id,name,name_hi,phone,delivery_fee,urgent_fee,paused_at").eq("is_active", true).neq("id", o.supplier_id).order("name")),
    run<{ id: string; material_id: string }[]>(db().from("offers").select("id,material_id").in("id", items.map((i) => i.offer_id)))]);
  const known = await run<{ supplier_id: string; material_id: string; supplier_rate: number }[]>(db().from("offers").select("supplier_id,material_id,supplier_rate").in("material_id", mine.map((x) => x.material_id)));
  const material = new Map(mine.map((x) => [x.id, x.material_id]));
  const others = suppliers.map((s) => ({ id: s.id, name: pick(l, s.name, s.name_hi) + (s.paused_at ? ` (${t("closed_now")})` : ""), phone: s.phone, delivery: s.delivery_fee + (o.delivery_type === "urgent" ? s.urgent_fee : 0),
    rates: Object.fromEntries(items.flatMap((i) => { const k = known.find((x) => x.supplier_id === s.id && x.material_id === material.get(i.offer_id)); return k ? [[i.id, k.supplier_rate]] : []; })) }));
  return (
    <section className="panel" id="reassign">
      <h2>{t("reassign_title")}</h2>
      <p className="mt-1 max-w-prose">{t(list.length ? "reassign_text" : "reassign_none", { m: money(o.commission_total) })}</p>
      {list.length > 0 && <ul className="rows mt-1">{list.map((s) => (
        <li key={s.supplier_id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3">
          <div className="min-w-52 flex-1"><p className="text-lg font-bold">{s.supplier_name}</p>
            <p>{t("reassign_math", { pay: money(s.payout), m: money(s.margin) })}</p>
            {s.margin < 0 && <p className="font-semibold">{t("reassign_loss", { m: money(-s.margin) })}</p>}</div>
          <div className="flex flex-wrap gap-2"><a className="btn" href={`tel:+91${s.supplier_phone}`} aria-label={t("call_name", { name: s.supplier_name })}>{t("call")}</a><ActionButton className="btn btn-main" action={reassignOrder.bind(null, o.id, s.supplier_id, s.payout)} confirm={t(s.margin < 0 ? "reassign_confirm_loss" : "reassign_confirm", { name: s.supplier_name, m: money(Math.abs(s.margin)) })}>{t("reassign_button")}</ActionButton></div>
        </li>
      ))}</ul>}
      {others.length > 0 && <details className="mt-3 border-t border-line pt-3" open={!list.length}><summary className="text-lg font-bold">{t("any_supplier")}</summary>
        <AnySupplier key={o.supplier_id} orderId={o.id} total={o.total} others={others} items={items.map((i) => ({ id: i.id, name: pick(l, i.name_en, i.name_hi), qty: Number(i.qty), unit: t(`u_${i.unit}` as Key), sell: i.sell_price }))} /></details>}
    </section>
  );
}
