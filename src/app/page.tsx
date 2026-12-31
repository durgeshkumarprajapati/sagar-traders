import Link from "next/link";
import { redirect } from "next/navigation";
import { RateBoard } from "@/components/rate-board";
import { SearchBox } from "@/components/search-box";
import { Showcase } from "@/components/showcase";
import { RatePrompt } from "@/components/rate-prompt";
import { MaterialArt } from "@/components/icons";
import { Empty } from "@/components/ui";
import { getProfile, homeFor } from "@/lib/auth";
import { db, rpc } from "@/lib/db";
import { liveDeals } from "@/lib/deals";
import { dateOnly } from "@/lib/format";
import { pick } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { getCategories, getSettings } from "@/lib/settings";
import { pickSlides } from "@/lib/showcase";
import type { MaterialHit, PublicOffer } from "@/lib/types";

export default async function Home() {
  const [me, { t, l }, hits, cats, s, offers] = await Promise.all([getProfile(), getT(), rpc<MaterialHit[]>("search_materials", { p_query: "", p_limit: 8 }), getCategories(), getSettings(),
    db().from("public_offers").select("*").eq("in_stock", true).order("updated_at", { ascending: false }).limit(200)]);
  if (me && me.role !== "customer") redirect(homeFor(me.role));
  const slides = pickSlides((offers.data as PublicOffer[] | null) ?? []);
  let deals = liveDeals(s, t);
  if (me && deals.length) { // someone who has ordered before is not offered the first-order one
    const before = await db().from("orders").select("id").eq("customer_id", me.id).not("status", "in", "(cancelled,pending_payment)").limit(1);
    if (before.data?.length) deals = deals.filter((d) => d.code !== "first");
  }
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:py-10">
      {me && <RatePrompt customerId={me.id} t={t} l={l} />}
      <div className="grid gap-8 lg:grid-cols-[5fr_6fr] lg:gap-12">
        <section className={`min-w-0 ${slides.length ? "lg:self-center" : ""}`}>
          <h1 className="max-w-[18ch]">{t("home_title")}</h1>
          <p className="mt-3 mb-5 max-w-[46ch] text-lg">{t("home_text")}</p>
          <SearchBox t={t} voice />
        </section>
        {slides.length > 0 && <Showcase slides={slides} signedIn={!!me} />}
        {deals.length > 0 && <section className="min-w-0 rounded-md border-2 border-white p-4 sm:p-5 lg:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4"><h2>{t("deals_title")}</h2><Link href="/legal/offers" className="link py-1 font-semibold">{t("deals_see_terms")}</Link></div>
          <ul className="mt-2 grid gap-x-8 gap-y-3 md:grid-cols-3">{deals.map((d) => <li key={d.code}><b className="block text-lg leading-snug">{d.title}</b>{d.text}</li>)}</ul>
          <p className="mt-3">{t("deals_exact")}</p>
        </section>}
        <section className={slides.length ? "" : "lg:col-start-1"}>
          <h2 className="mb-3">{t("home_kinds")}</h2>
          <ul className="grid grid-cols-3 gap-2">
            {cats.map((c) => <li key={c.id}><Link href={`/search?c=${c.slug}`} className="flex h-full flex-col items-center gap-1 rounded-md bg-board p-2.5 text-center leading-tight font-semibold hover:bg-lift"><MaterialArt slug={c.slug} className="size-11 bg-transparent" />{pick(l, c.name_en, c.name_hi)}</Link></li>)}
          </ul>
        </section>
        <section>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4"><h2>{t("todays_rates")}</h2><span className="num">{dateOnly(new Date().toISOString(), l)}</span></div>
          {hits.length ? <><RateBoard hits={hits} t={t} l={l} /><Link href="/search" className="btn mt-4">{t("see_all_materials")}</Link></> : <Empty text={t("no_materials_yet")} />}
        </section>
      </div>
      <section className="mt-10 grid gap-4 md:grid-cols-2">
        <div className="panel flex flex-col items-start"><h2>{t("calc_title")}</h2><p className="mt-1 mb-4 max-w-[46ch] flex-1">{t("calc_card")}</p><Link href="/calculator" className="btn">{t("calc_open")}</Link></div>
        <div className="panel flex flex-col items-start"><h2>{t("bulk_title")}</h2><p className="mt-1 mb-4 max-w-[46ch] flex-1">{t("bulk_card")}</p><Link href="/bulk" className="btn">{t("bulk_ask")}</Link></div>
      </section>
      <section className="mt-10 grid gap-6 border-t border-line pt-7 md:grid-cols-3">
        <div><h3>{t("why_compare")}</h3><p className="mt-1">{t("why_compare_text")}</p></div>
        <div><h3>{t("why_pay")}</h3><p className="mt-1">{t("why_pay_text", { p: s.cod_min_percent })}</p></div>
        <div><h3>{t("why_area")}</h3><p className="mt-1">{t("why_area_text", { area: pick(l, s.service_area_en, s.service_area_hi) })}</p></div>
      </section>
    </div>
  );
}
