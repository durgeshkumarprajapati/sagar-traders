import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { followRate } from "@/app/actions/alerts";
import { ActionButton } from "@/components/form";
import { AddToCart } from "./add";
import { Results } from "@/components/instant";
import { Bones } from "@/components/skeleton";
import { MaterialArt, TruckIcon } from "@/components/icons";
import { Empty, Page, Rating, Stars } from "@/components/ui";
import { getProfile } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { DECIMAL_UNITS, dateOnly, dateTime, money, qtyText } from "@/lib/format";
import { pick, unitFor, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import type { Material, PublicOffer } from "@/lib/types";

const uuid = /^[0-9a-f-]{36}$/;
const load = cache(async (id: string) => (uuid.test(id) ? run<Material | null>(db().from("materials").select("*").eq("id", id).eq("is_active", true).maybeSingle()) : null));

export async function generateMetadata({ params }: PageProps<"/material/[id]">) {
  const m = await load((await params).id), { l } = await getT();
  return { title: m ? pick(l, m.name_en, m.name_hi) : undefined };
}

export default async function MaterialPage({ params, searchParams }: PageProps<"/material/[id]">) {
  const [me, m] = await Promise.all([getProfile(), params.then((p) => load(p.id))]);
  if (me?.role === "supplier") redirect("/supplier/rates"); // not other suppliers' rates
  if (!m) notFound();
  const sort = (await searchParams).sort === "rating" ? "rating" : "price";
  // Asked together. Not fatal: this page must open even if alerts are not set up in the database yet.
  const [{ t, l }, offers, follows] = await Promise.all([getT(), run<PublicOffer[]>(db().from("public_offers").select("*").eq("material_id", m.id).order("in_stock", { ascending: false }).order(sort === "rating" ? "rating" : "sell_price", { ascending: sort === "price" }).order("sell_price")),
    me?.role === "customer" ? db().from("price_alerts").select("material_id").eq("customer_id", me.id).eq("material_id", m.id).maybeSingle().then((x) => !!x.data) : false]);
  const reviews = offers.length ? await run<{ id: string; supplier_id: string; rating: number; comment: string; created_at: string; customer_name: string }[]>(
    db().from("review_list").select("id,supplier_id,rating,comment,created_at,customer_name").in("supplier_id", offers.map((o) => o.supplier_id)).eq("is_hidden", false).neq("comment", "").order("created_at", { ascending: false }).limit(60)) : [];
  const unit = t(`u_${m.unit}` as Key), best = Math.min(...offers.filter((o) => o.in_stock).map((o) => o.sell_price));
  return (
    <Page title={<span className="flex items-center gap-4">{!m.image_url && <MaterialArt slug={offers[0]?.category_slug ?? ""} className="size-16 md:size-20" />}{pick(l, m.name_en, m.name_hi)}</span>}
      side={offers.length > 1 && <form className="flex items-center gap-2"><label htmlFor="sort" className="font-semibold">{t("sort_by")}</label><select id="sort" name="sort" defaultValue={sort} className="input w-auto"><option value="price">{t("sort_price")}</option><option value="rating">{t("sort_rating")}</option></select><button className="btn btn-small" type="submit">{t("apply")}</button></form>}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {m.image_url && <a href={m.image_url} target="_blank" rel="noreferrer" className="mb-5 block w-fit"><img src={m.image_url} alt={pick(l, m.name_en, m.name_hi)} className="h-52 max-w-full rounded-md bg-board object-contain md:h-72" /></a>}
      {pick(l, m.description_en, m.description_hi) && <p className="-mt-2 mb-5 max-w-prose">{pick(l, m.description_en, m.description_hi)}</p>}
      <p className="mb-3 text-lg">{t(offers.length === 1 ? "compare_one" : "compare_n", { n: offers.length })}</p>
      {me?.role !== "admin" && <div className="mb-5 flex flex-wrap gap-2">
        {!me ? <Link className="btn btn-small" href={`/login?next=${encodeURIComponent(`/material/${m.id}`)}`}>{t("follow_on")}</Link>
          : <ActionButton key={String(follows)} className="btn btn-small" action={followRate.bind(null, m.id, !follows)}>{t(follows ? "follow_off" : "follow_on")}</ActionButton>}
        <Link className="btn btn-small" href={`/bulk?m=${m.id}`}>{t("bulk_ask")}</Link></div>}
      {!offers.length && <Empty text={t("no_supplier_now")} href="/search" cta={t("see_all_materials")} />}
      <Results wait={<Bones kind="rows" />}><ul className="space-y-3">
        {offers.map((o) => {
          const own = reviews.filter((r) => r.supplier_id === o.supplier_id).slice(0, 5);
          return (
            <li key={o.id} className={`rounded-md bg-board p-4 md:p-5 ${o.in_stock && o.sell_price === best ? "border-2 border-white" : "border-2 border-transparent"}`}>
              <div className="grid gap-x-6 gap-y-3 md:grid-cols-[1fr_auto_auto] md:items-center">
                <div>
                  <h2 className="flex flex-wrap items-center gap-2">{pick(l, o.supplier_name, o.supplier_name_hi)}{offers.length > 1 && o.in_stock && o.sell_price === best && <span className="tag [font-stretch:100%]">{t("lowest")}</span>}</h2>
                  <p className="mt-0.5"><Rating value={o.rating} count={o.review_count} t={t} /></p>
                  <p className="mt-1.5 flex items-start gap-2"><TruckIcon className="mt-0.5 size-5" /><span>{t("eta_normal", { h: o.normal_hours, fee: o.delivery_fee ? money(o.delivery_fee) : t("free") })}{o.offers_urgent && <><br />{t("eta_urgent", { h: o.urgent_hours, fee: money(o.delivery_fee + o.urgent_fee) })}</>}</span></p>
                </div>
                <div className="md:text-right"><span className="rate text-4xl leading-none">{money(o.sell_price)}</span> <span>{t("per_unit", { unit })}</span><span className="num block">{t("min_order", { q: qtyText(o.min_qty), unit: unitFor(t, m.unit, o.min_qty) })}</span><span className="num block">{t("rate_updated", { d: dateOnly(o.updated_at, l) })}</span></div>
                {o.in_stock ? <AddToCart offerId={o.id} min={Number(o.min_qty)} decimal={DECIMAL_UNITS.includes(m.unit)} unit={unit} /> : <b>{t(o.supplier_closed ? "closed_now" : "out_of_stock")}</b>}
              </div>
              {own.length > 0 && <details className="mt-3 border-t border-line pt-3"><summary className="font-semibold">{t("read_reviews", { n: own.length })}</summary>
                <ul className="rows mt-2">{own.map((r) => <li key={r.id} className="py-3"><p className="flex flex-wrap items-center gap-2"><Stars value={r.rating} t={t} /><b>{r.customer_name.split(" ")[0]}</b><span className="num">{dateTime(r.created_at, l)}</span></p><p className="mt-1 max-w-prose">{r.comment}</p></li>)}</ul></details>}
            </li>
          );
        })}
      </ul></Results>
      <p className="mt-4">{t("prices_include_gst")}</p>
    </Page>
  );
}
