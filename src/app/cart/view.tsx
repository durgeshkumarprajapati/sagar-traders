"use client";
import Link from "next/link";
import { cart, useCart } from "@/components/cart-store";
import { ErrorBox } from "@/components/form";
import { useT } from "@/components/i18n";
import { MaterialArt } from "@/components/icons";
import { Quantity } from "@/components/quantity";
import { useOffers } from "@/components/use-offers";
import { DECIMAL_UNITS, lineTotal, money } from "@/lib/format";
import { pick, type Key } from "@/lib/i18n";

export function CartView() {
  const { t, l } = useT(), lines = useCart(), { offers, failed, reload } = useOffers(lines.map((x) => x.offerId));
  if (!lines.length) return <div className="panel py-9"><p className="text-lg">{t("cart_empty")}</p><Link href="/search" className="btn btn-main mt-4">{t("find_materials")}</Link></div>;
  if (failed && !offers) return <><ErrorBox>{t("err_OFFLINE")}</ErrorBox><button type="button" className="btn mt-4" onClick={reload}>{t("try_again")}</button></>;
  if (!offers) return <p role="status">{t("loading")}</p>;
  const by = new Map(offers.map((o) => [o.id, o]));
  const closed = lines.filter((x) => by.get(x.offerId)?.supplier_closed), gone = lines.filter((x) => !by.get(x.offerId)?.in_stock && !closed.includes(x));
  // One group per supplier. Not Map.groupBy, which crashes on iPhones older than iOS 17.4.
  const groups = new Map<string, typeof lines>();
  for (const x of lines) {
    const o = by.get(x.offerId);
    if (o?.in_stock) groups.set(o.supplier_id, [...(groups.get(o.supplier_id) ?? []), x]);
  }
  return (
    <div className="space-y-6">
      {groups.size > 1 && <p className="max-w-prose">{t("cart_split")}</p>}
      {closed.length > 0 && <ErrorBox>{t("cart_closed", { name: [...new Set(closed.map((x) => pick(l, by.get(x.offerId)!.supplier_name, by.get(x.offerId)!.supplier_name_hi)))].join(", ") })} <button type="button" className="link font-semibold" onClick={() => cart.remove(closed.map((x) => x.offerId))}>{t("remove_them")}</button></ErrorBox>}
      {gone.length > 0 && <ErrorBox>{t("cart_gone", { n: gone.length })} <button type="button" className="link font-semibold" onClick={() => cart.remove(gone.map((x) => x.offerId))}>{t("remove_them")}</button></ErrorBox>}
      {[...groups].map(([sid, list]) => {
        const s = by.get(list[0].offerId)!, sum = list.reduce((n, x) => n + lineTotal(x.qty, by.get(x.offerId)!.sell_price), 0);
        return (
          <section key={sid} className="panel">
            <h2>{pick(l, s.supplier_name, s.supplier_name_hi)}</h2>
            <ul className="rows mt-1">
              {list.map((x) => {
                const o = by.get(x.offerId)!, unit = t(`u_${o.unit}` as Key);
                return (
                  <li key={x.offerId} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 py-4">
                    <MaterialArt slug={o.category_slug} src={o.image_url} className="size-12" />
                    <span><b className="block leading-tight">{pick(l, o.name_en, o.name_hi)}</b><span className="num">{money(o.sell_price)} {t("per_unit", { unit })}</span></span>
                    <span className="rate text-xl">{money(lineTotal(x.qty, o.sell_price))}</span>
                    <span className="col-span-3 flex items-center justify-between gap-3 sm:pl-15"><Quantity value={x.qty} min={Number(o.min_qty)} decimal={DECIMAL_UNITS.includes(o.unit)} unit={unit} onChange={(q) => cart.set(x.offerId, q)} /><button type="button" className="link min-h-11 px-2 font-semibold" onClick={() => cart.remove([x.offerId])}>{t("remove")}</button></span>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-4 border-t-2 border-white pt-4">
              <p><span className="block">{t("material_total")}</span><span className="rate text-3xl leading-tight">{money(sum)}</span></p>
              <Link href={`/checkout/${sid}`} className="btn btn-main">{t("order_from", { name: pick(l, s.supplier_name, s.supplier_name_hi) })}</Link>
            </div>
          </section>
        );
      })}
    </div>
  );
}
