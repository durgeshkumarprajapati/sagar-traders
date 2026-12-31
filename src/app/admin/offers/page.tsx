import Link from "next/link";
import { saveOffers } from "@/app/actions/admin";
import { ActionForm, Check, Field, Submit } from "@/components/form";
import { Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, rpc, run } from "@/lib/db";
import { fromPaise, gatewayFee, money, todayIST } from "@/lib/format";
import { pick, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { getSettings } from "@/lib/settings";
import type { AdminOffer, OfferCode } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_offers") });

export default async function Offers() {
  await requireRole("admin");
  const [{ t, l }, s, used, rates] = await Promise.all([getT(), getSettings(), rpc<{ offer_code: OfferCode; orders: number; given: number; kept: number }[]>("offers_used", { p_from: `${todayIST().slice(0, 7)}-01` }),
    run<AdminOffer[]>(db().from("admin_offers").select("*").eq("is_active", true).order("name_en"))]);
  const low = rates.filter((r) => r.commission <= gatewayFee(r.sell_price, s.gateway_fee_bp)), two = "grid gap-4 sm:grid-cols-2", sum = (k: "given" | "kept") => used.reduce((n, u) => n + Number(u[k]), 0);
  return (
    <Page title={t("nav_offers")} wide={false}>
      <p className="-mt-3 mb-5 max-w-prose">{t("deals_admin_help")} <Link className="link font-semibold" href="/legal/offers">{t("deals_see_terms")}</Link></p>
      <section className="panel mb-6"><h2>{t("deals_month")}</h2>
        {used.length ? <ul className="rows mt-1">{used.map((u) => <li key={u.offer_code} className="flex justify-between gap-4 py-3"><span><b className="block">{t(`f_deal_${u.offer_code}` as Key)}</b>{t(Number(u.orders) === 1 ? "deals_used_one" : "deals_used_n", { n: Number(u.orders) })}</span><span className="rate">{money(Number(u.given))}</span></li>)}
          <li className="flex justify-between gap-4 py-3"><span>{t("deals_kept")}</span><span className="rate">{money(sum("kept"))}</span></li></ul> : <p className="mt-1">{t("deals_unused")}</p>}
      </section>
      {low.length > 0 && <section className="panel mb-6"><h2>{t("deals_low", { n: low.length })}</h2><p className="mt-1 max-w-prose">{t("deals_low_help", { p: s.gateway_fee_bp / 100 })}</p>
        <details className="mt-2"><summary className="font-semibold">{t("deals_low_show")}</summary><ul className="rows mt-2">{low.map((r) => <li key={r.id} className="py-2.5"><Link className="link font-semibold" href={`/admin/suppliers/${r.supplier_id}`}>{pick(l, r.name_en, r.name_hi)}</Link><span className="block">{r.supplier_name}</span><span className="num block">{t("deals_low_row", { c: money(r.commission), f: money(gatewayFee(r.sell_price, s.gateway_fee_bp)) })}</span></li>)}</ul></details></section>}
      <ActionForm action={saveOffers} className="space-y-6">
        <section className="panel space-y-4"><h2>{t("f_deal_first")}</h2><Check name="offer_first_on" label={t("f_deal_on")} defaultChecked={s.offer_first_on} /><Field name="offer_first_max" label={t("f_deal_delivery_max")} defaultValue={fromPaise(s.offer_first_max)} inputMode="decimal" /></section>
        <section className="panel space-y-4"><h2>{t("f_deal_big")}</h2><Check name="offer_big_on" label={t("f_deal_on")} defaultChecked={s.offer_big_on} /><div className={two}><Field name="offer_big_min" label={t("f_deal_big_min")} defaultValue={fromPaise(s.offer_big_min)} inputMode="decimal" /><Field name="offer_big_max" label={t("f_deal_delivery_max")} defaultValue={fromPaise(s.offer_big_max)} inputMode="decimal" /></div></section>
        <section className="panel space-y-4"><h2>{t("f_deal_loyal")}</h2><Check name="offer_loyal_on" label={t("f_deal_on")} defaultChecked={s.offer_loyal_on} /><div className={two}><Field name="offer_loyal_orders" label={t("f_deal_orders")} hint={t("deal_orders_hint")} defaultValue={s.offer_loyal_orders} inputMode="numeric" /><Field name="offer_loyal_min" label={t("f_deal_loyal_min")} hint={t("deal_loyal_min_hint")} defaultValue={fromPaise(s.offer_loyal_min)} inputMode="decimal" /><Field name="offer_loyal_off" label={t("f_deal_off")} defaultValue={fromPaise(s.offer_loyal_off)} inputMode="decimal" /></div></section>
        <section className="panel space-y-4"><h2>{t("deals_all")}</h2><div className={two}><Field name="offer_keep_percent" label={t("f_deal_keep")} hint={t("deal_keep_hint")} defaultValue={s.offer_keep_percent} inputMode="numeric" /><Field name="offers_until" type="date" label={t("f_deal_until")} hint={t("deal_until_hint")} defaultValue={s.offers_until ?? ""} /></div></section>
        <Submit>{t("deals_save")}</Submit>
      </ActionForm>
    </Page>
  );
}
