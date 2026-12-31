import Link from "next/link";
import { Results } from "@/components/instant";
import { Bones } from "@/components/skeleton";
import { Columns } from "@/components/charts";
import { Bars, Tile } from "@/components/dashboard-parts";
import { PeriodFilter, periodText } from "@/components/period-filter";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { offDelivery } from "@/lib/deals";
import { dateOnly, money, qtyText, todayIST } from "@/lib/format";
import { pick, unitFor } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { addDays, readPeriod } from "@/lib/period";
import { loadSpending, siteKey, siteName, sumBy } from "@/lib/spending";

export const generateMetadata = async () => ({ title: (await getT()).t("spend_title") });

/** What a client paid for delivered orders, by month, site and material. */
export default async function Spending({ searchParams }: PageProps<"/spending">) {
  const me = await requireRole("customer", "/spending"), sp = await searchParams, { t, l } = await getT();
  const { from, to, today } = readPeriod(sp, addDays(todayIST(), -364)), site = typeof sp.site === "string" ? sp.site : "";
  const { sites, orders } = await loadSpending(me.id, from, to, site), chosen = sites.find(([k]) => k === site);
  const query = (o: Record<string, string | number> = {}) => new URLSearchParams(Object.entries({ from, to, ...(chosen && { site }), ...o }).filter(([k]) => k !== "page").map(([k, v]) => [k, String(v)])).toString();
  const total = orders.reduce((n, o) => n + o.total, 0), carriage = orders.reduce((n, o) => n + o.delivery_fee - offDelivery(o.offer_code, o.discount), 0);
  const lines = orders.flatMap((o) => o.items), materials = sumBy(lines, (i) => `${i.name_en}|${i.unit}`, (i) => i.amount), places = sumBy(orders, siteKey, (o) => o.total);
  // Every month in the period, including the ones with nothing.
  const start = from && orders.length && from > orders.at(-1)!.day ? from : (orders.at(-1)?.day ?? to), months = new Map<string, number>();
  for (let m = start.slice(0, 7); m <= to.slice(0, 7); m = addDays(`${m}-28`, 5).slice(0, 7)) months.set(m, 0);
  for (const o of orders) months.set(o.day.slice(0, 7), (months.get(o.day.slice(0, 7)) ?? 0) + o.total);
  const name = new Intl.DateTimeFormat(l === "hi" ? "hi-IN-u-nu-latn" : "en-IN", { timeZone: "UTC", month: "short", year: "numeric" }), nothing = t("nothing_in_dates");
  return (
    <Page title={t("spend_title")} side={orders.length > 0 && <a className="btn btn-main" href={`/spending/export?${query()}`} download>{t("spend_download")}</a>}>
      <p className="-mt-3 mb-5 max-w-prose">{t("spend_help")}</p>
      <PeriodFilter {...{ from, to, today, t, l }} hidden={chosen && { site }} href={(o) => `/spending?${query(o)}`} />
      {sites.length > 1 && <nav className="-mt-2 mb-6 flex flex-wrap gap-2" aria-label={t("spend_pick_site")}>{[["", t("spend_all_sites")], ...sites].map(([k, v]) => <Link key={k} href={`/spending?${new URLSearchParams({ from, to, ...(k && { site: k }) })}`} aria-current={k === (chosen ? site : "") ? "true" : undefined} className="btn btn-small max-w-full aria-[current]:border-white aria-[current]:bg-deep"><span className="truncate pt-0.5">{v}</span></Link>)}</nav>}
      <Results wait={<Bones kind="dash" />}>
      <p className="mb-4 text-lg font-semibold wrap-anywhere">{periodText(from, to, t, l)}{chosen && `, ${chosen[1]}`}</p>
      {orders.length ? <>
        <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"><Tile k={t("spend_total")} v={money(total)} /><Tile k={t("spend_material")} v={money(total - carriage)} /><Tile k={t("spend_delivery")} v={money(carriage)} /><Tile k={t("orders_delivered")} v={orders.length} /></dl>
        <div className="my-4"><Columns title={t("spend_by_month")} kind="money" points={[...months].map(([m, v]) => ({ label: name.format(new Date(`${m}-01`)), value: v }))} /></div>
        <div className="grid gap-x-4 lg:grid-cols-2 lg:items-start">
          <Bars title={t("spend_by_site")} empty={nothing} rows={places.map((p) => ({ key: p.key, label: siteName(p.items[0]), note: t(p.items.length === 1 ? "spend_one" : "spend_n", { n: p.items.length }), value: p.value, text: money(p.value) }))} />
          <Bars title={t("spend_by_material")} empty={nothing} rows={materials.map((m) => { const q = m.items.reduce((n, i) => n + Number(i.qty), 0), i = m.items[0]; return { key: m.key, label: pick(l, i.name_en, i.name_hi), note: `${qtyText(q)} ${unitFor(t, i.unit, q)}`, value: m.value, text: money(m.value) }; })} />
        </div>
        <section className="panel"><h3 className="mb-1">{t("spend_orders")}</h3><ul className="rows">{orders.slice(0, 100).map((o) => <li key={o.id}><Link href={`/orders/${o.id}`} className="-mx-2 grid grid-cols-[1fr_auto] gap-x-4 rounded-md px-2 py-3 hover:bg-lift"><b className="num">{o.order_no}</b><span className="rate">{money(o.total)}</span><span className="min-w-0 wrap-anywhere">{siteName(o)}</span><span className="num text-right">{dateOnly(o.day, l)}</span></Link></li>)}</ul>{orders.length > 100 && <p className="mt-2">{t("spend_more")}</p>}</section>
      </> : <Empty text={t("spend_none")} />}
      <p className="mt-4 max-w-prose">{t("spend_note")}</p>
      </Results>
    </Page>
  );
}
