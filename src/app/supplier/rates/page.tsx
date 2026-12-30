import Link from "next/link";
import { sendRequest, withdrawRequest } from "@/app/actions/offers";
import { setStock } from "@/app/actions/supplier";
import { ActionButton, ActionForm, Field, PhotoField, Submit } from "@/components/form";
import { MaterialArt } from "@/components/icons";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { dateTime, fromPaise, money, qtyText } from "@/lib/format";
import { pick, unitFor, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import type { AdminOffer, OfferRequest } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_rates") });
export default async function Rates() {
  const me = await requireRole("supplier", "/supplier/rates");
  const { t, l } = await getT();
  const [list, requests] = await Promise.all([
    run<AdminOffer[]>(db().from("admin_offers").select("id,material_id,name_en,name_hi,unit,supplier_rate,min_qty,in_stock,image_url,category_slug").eq("supplier_id", me.supplier_id!).eq("is_active", true).order("name_en")),
    run<OfferRequest[]>(db().from("offer_request_list").select("*").eq("supplier_id", me.supplier_id!).neq("status", "withdrawn").order("created_at", { ascending: false }).limit(60)),
  ]);
  const waiting = requests.filter((r) => r.status === "pending"), decided = requests.filter((r) => r.status !== "pending").slice(0, 20);
  const Name = (r: { name_en: string; name_hi: string }) => pick(l, r.name_en, r.name_hi);
  return (
    <Page title={t("nav_rates")} side={<Link href="/supplier/rates/new" className="btn btn-main">{t("add_product")}</Link>}>
      <p className="-mt-3 mb-5 max-w-prose">{t("rates_note")}</p>
      {waiting.length > 0 && <section className="mb-8"><h2 className="mb-3">{t("waiting_approval", { n: waiting.length })}</h2>
        <ul className="rows panel border-2 border-white py-0">{waiting.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
          <span className="flex min-w-0 flex-1 basis-56 items-start gap-3"><MaterialArt slug={r.category_slug ?? ""} src={r.sent_image_url || r.image_url} className="size-14" /><span className="min-w-0"><b className="text-lg">{Name(r)}</b><span className="num block whitespace-normal">{r.old_rate === r.supplier_rate && r.sent_image_url && <b>{t("kind_photo")}. </b>}{r.old_rate && r.old_rate !== r.supplier_rate ? t("rate_from_to", { a: money(r.old_rate), b: money(r.supplier_rate) }) : money(r.supplier_rate)} {t("per_unit", { unit: t(`u_${r.unit}` as Key) })}. {t("min_order", { q: qtyText(r.min_qty), unit: unitFor(t, r.unit, r.min_qty) })}</span><span className="num block whitespace-normal">{t("sent_on", { d: dateTime(r.created_at, l) })}</span></span></span>
          <ActionButton className="btn btn-small" action={withdrawRequest.bind(null, r.id)} confirm={t("withdraw_confirm")}>{t("withdraw")}</ActionButton></li>)}</ul></section>}
      <h2 className="mb-3">{t("live_rates")}</h2>
      {list.length ? <ul className="rows rounded-md border-2 border-white bg-board">{list.map((o) => {
        const unit = t(`u_${o.unit}` as Key), open = waiting.some((r) => r.material_id === o.material_id);
        return <li key={o.id} className="px-4 py-3"><div className="flex items-center gap-3"><MaterialArt slug={o.category_slug} src={o.image_url} className="size-14" /><span className="min-w-0 flex-1"><b className="block text-lg">{Name(o)}</b>{t("min_order", { q: qtyText(o.min_qty), unit: unitFor(t, o.unit, o.min_qty) })}{!o.in_stock && <span className="tag mt-1 flex w-fit border-warn">{t("out_of_stock")}</span>}</span><span className="shrink-0 text-right"><span className="rate block text-2xl">{money(o.supplier_rate)}</span>{t("per_unit", { unit })}</span></div>
          <div className="mt-2"><ActionButton className="btn btn-small" action={setStock.bind(null, o.id, !o.in_stock)}>{t(o.in_stock ? "mark_out" : "mark_in")}</ActionButton></div>
          {open ? <p className="mt-1 font-semibold">{t("change_waiting")}</p> : <details className="mt-1"><summary className="py-1 font-semibold">{t("change_rate")}</summary>
            <ActionForm action={sendRequest.bind(null, o.material_id)} className="space-y-4 pt-2 pb-3"><div className="grid gap-4 sm:grid-cols-2"><Field name="supplier_rate" label={t("f_new_rate", { unit })} defaultValue={fromPaise(o.supplier_rate)} inputMode="decimal" /><Field name="min_qty" label={t("f_min_qty")} defaultValue={Number(o.min_qty)} inputMode="decimal" /></div><PhotoField label={t("f_photo_opt")} hint={t(o.image_url ? "photo_has_hint" : "photo_new_hint")} current={o.image_url} /><p>{t("old_rate_stays")}</p><Submit>{t("send_for_approval")}</Submit></ActionForm></details>}</li>;
      })}</ul> : <Empty text={t("no_rates")} href="/supplier/rates/new" cta={t("add_product")} />}
      {decided.length > 0 && <section className="mt-8"><h2 className="mb-3">{t("recent_answers")}</h2><ul className="rows panel py-0">{decided.map((r) => <li key={r.id} className="py-3"><span className="flex flex-wrap items-center gap-2"><b>{Name(r)}</b><span className="num">{money(r.supplier_rate)}</span><span className={`tag ${r.status === "rejected" ? "border-warn" : "tag-solid"}`}>{t(`rq_${r.status}` as Key)}</span></span>{r.reason && <span className="block">{t("reason_is", { r: r.reason })}</span>}<span className="num block">{r.decided_at && dateTime(r.decided_at, l)}</span></li>)}</ul></section>}
    </Page>
  );
}
