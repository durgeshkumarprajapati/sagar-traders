import Link from "next/link";
import { Columns } from "@/components/charts";
import { PeriodFilter, periodText, type SupplierName } from "@/components/period-filter";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, rpc, run } from "@/lib/db";
import { money, qtyText, todayIST } from "@/lib/format";
import { pick, unitFor, type Key, type T } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { addDays, daysBetween, readPeriod } from "@/lib/period";
import type { Analytics, Report } from "@/lib/types";

const STATUS = ["placed", "accepted", "dispatched", "delivered", "rejected", "cancelled"] as const;

/** Change against the same number of days just before. Arrow and words, never colour alone. */
function Change({ now, before, t }: { now: number; before: number | null; t: T }) {
  if (before === null) return null;
  if (now === before) return <span className="block">{t("same_as_before")}</span>;
  const pct = before > 0 ? Math.round((Math.abs(now - before) / before) * 100) : null;
  return <span className="num block whitespace-normal">{now > before ? "▲" : "▼"} {pct === null ? t(now > before ? "more_than_before" : "less_than_before") : t(now > before ? "up_by" : "down_by", { p: pct })}</span>;
}
const Tile = ({ k, v, children }: { k: string; v: string | number; children?: React.ReactNode }) => <div className="panel min-w-0"><dt>{k}</dt><dd><span className="rate block text-[clamp(1.1rem,5vw,1.5rem)] leading-tight sm:text-3xl">{v}</span>{children}</dd></div>;

/** Bars in one colour, longest first, with the value written beside each. */
function Bars({ title, rows, empty }: { title: string; rows: { key: string; label: string; note?: string; value: number; text: string; href?: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="panel mb-4 min-w-0 break-inside-avoid"><h3 className="mb-3">{title}</h3>
      {rows.some((r) => r.value > 0) ? <ul className="space-y-3">{rows.map((r) => (
        <li key={r.key}><div className="flex items-baseline justify-between gap-3"><span className="min-w-0 break-words">{r.href ? <Link className="link font-semibold" href={r.href}>{r.label}</Link> : <b className="font-semibold">{r.label}</b>}{r.note && <span className="block text-[1rem]">{r.note}</span>}</span><span className="rate">{r.text}</span></div>
          <div className="mt-1 h-2.5 rounded-r-[4px] bg-deep" aria-hidden="true"><div className="h-full rounded-r-[4px] bg-mark" style={{ width: `${(Math.max(r.value, 0) / max) * 100}%` }} /></div></li>
      ))}</ul> : <p>{empty}</p>}
    </section>
  );
}

export const generateMetadata = async () => ({ title: (await getT()).t("nav_dashboard") });

export default async function Dashboard({ searchParams }: PageProps<"/admin/dashboard">) {
  await requireRole("admin", "/admin/dashboard");
  const { t, l } = await getT(), sp = await searchParams, { from, to, today } = readPeriod(sp, addDays(todayIST(), -29));
  const suppliers = await run<SupplierName[]>(db().from("suppliers").select("id,name,name_hi").order("name")), supplier = suppliers.find((s) => s.id === sp.sup)?.id ?? "";
  const args = { p_supplier: supplier || null }, length = from ? daysBetween(from, to) : 0;
  const [r, a, before] = await Promise.all([
    rpc<Report>("admin_report", { ...args, p_from: from || null, p_to: to }), rpc<Analytics>("admin_analytics", { ...args, p_from: from || null, p_to: to }),
    from ? rpc<Report>("admin_report", { ...args, p_from: addDays(from, -length), p_to: addDays(from, -1) }) : null]);
  const href = (o: Record<string, string | number>) => `/admin/dashboard?${new URLSearchParams(Object.entries({ sup: supplier, from, to, ...o }).filter(([k]) => k !== "page").map(([k, v]) => [k, String(v)]))}`;

  // Every day in the period, including quiet ones. Long periods are grouped by month.
  const start = from || [a.first_day, r.by_day.at(-1)?.day].filter((d) => !!d).sort()[0] || to, monthly = daysBetween(start, to) > 62, sums = new Map<string, { commission: number; orders: number }>();
  for (let d = start; d <= to; d = addDays(d, 1)) sums.set(monthly ? d.slice(0, 7) : d, { commission: 0, orders: 0 });
  for (const d of r.by_day) { const s = sums.get(monthly ? d.day.slice(0, 7) : d.day); if (s) { s.commission += d.commission; s.orders += d.orders; } }
  const name = new Intl.DateTimeFormat(l === "hi" ? "hi-IN-u-nu-latn" : "en-IN", { timeZone: "UTC", ...(monthly ? { month: "short", year: "numeric" } : { day: "numeric", month: "short" }) });
  const series = [...sums].map(([d, s]) => ({ label: name.format(new Date(monthly ? `${d}-01` : d)), ...s }));

  const live = (a.modes.full ?? 0) + (a.modes.cod ?? 0); // orders that were not refused or cancelled
  const time = (m: number | null) => (m === null ? "–" : m < 60 ? t("dur_min", { n: Math.max(1, m) }) : m < 2880 ? t("dur_hr", { n: Math.round(m / 60) }) : t("dur_day", { n: Math.round(m / 1440) }));
  const share = (n: number) => (live ? `${n} (${Math.round((n / live) * 100)}%)` : "0"), nothing = t("nothing_in_dates");
  return (
    <Page title={t("nav_dashboard")} side={<Link className="btn" href="/admin/reports">{t("open_reports")}</Link>}>
      <PeriodFilter {...{ suppliers, supplier, from, to, today, href, t, l }} />
      <p className="mb-4 text-lg font-semibold">{periodText(from, to, t, l)}{before && `. ${t("compared_with", { n: length })}`}</p>
      {!r.orders && !r.delivered ? <Empty text={nothing} /> : <>
        <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          <Tile k={t("orders_received")} v={r.orders}><Change now={r.orders} before={before?.orders ?? null} t={t} /></Tile>
          <Tile k={t("order_value")} v={money(r.value)}><Change now={r.value} before={before?.value ?? null} t={t} /></Tile>
          <Tile k={t("average_order")} v={money(live ? Math.round(r.value / live / 100) * 100 : 0)} />
          <Tile k={t("total_commission")} v={money(r.commission)}><Change now={r.commission} before={before?.commission ?? null} t={t} /></Tile>
          <Tile k={t("after_fee")} v={money(r.commission - r.fee)} />
          <Tile k={t("orders_delivered")} v={r.delivered}><Change now={r.delivered} before={before?.delivered ?? null} t={t} /></Tile>
        </dl>
        <div className="mt-4 grid gap-4 lg:grid-cols-2"><Columns title={t(monthly ? "commission_by_month" : "commission_by_day")} kind="money" points={series.map((s) => ({ label: s.label, value: s.commission }))} /><Columns title={t(monthly ? "orders_by_month" : "orders_by_day")} kind="count" points={series.map((s) => ({ label: s.label, value: s.orders }))} /></div>
        <div className="mt-4 gap-4 md:columns-2">
          <Bars title={t("top_suppliers")} empty={nothing} rows={[...r.by_supplier].sort((x, y) => y.value - x.value).filter((s) => s.orders || s.delivered).slice(0, 8).map((s) => ({ key: s.id, label: pick(l, s.name, s.name_hi), note: t("supplier_note", { n: s.orders, c: money(s.commission) }), value: s.value, text: money(s.value), href: `/admin/orders?sup=${s.id}` }))} />
          <Bars title={t("top_materials")} empty={nothing} rows={a.materials.map((m) => ({ key: m.name_en + m.unit, label: pick(l, m.name_en, m.name_hi), note: `${qtyText(m.qty)} ${unitFor(t, m.unit, m.qty)}`, value: m.value, text: money(m.value) }))} />
          <Bars title={t("orders_by_status")} empty={nothing} rows={STATUS.map((s) => ({ key: s, label: t(`st_${s}` as Key), value: a.by_status[s] ?? 0, text: String(a.by_status[s] ?? 0), href: `/admin/orders?s=${s}${supplier && `&sup=${supplier}`}` }))} />
          <Bars title={t("top_areas")} empty={nothing} rows={a.areas.map((x) => ({ key: x.pincode, label: [x.pincode, pick(l, x.area_name ?? "", x.area_name_hi)].filter(Boolean).join(", "), note: money(x.value), value: x.orders, text: String(x.orders) }))} />
          <Bars title={t("how_clients_pay")} empty={nothing} rows={(["full", "cod"] as const).map((m) => ({ key: m, label: t(`mode_${m}`), value: a.modes[m] ?? 0, text: share(a.modes[m] ?? 0) }))} />
          <Bars title={t("delivery_speeds")} empty={nothing} rows={(["normal", "urgent"] as const).map((m) => ({ key: m, label: t(m), value: a.speeds[m] ?? 0, text: share(a.speeds[m] ?? 0) }))} />
        </div>
        <h2 className="mt-4 mb-3">{t("clients_service")}</h2>
        <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Tile k={t("clients_ordered")} v={a.clients}><span className="block">{t("clients_new", { n: a.new_clients })}</span></Tile>
          <Tile k={t("average_rating")} v={a.ratings ? t("out_of_five", { n: Number(a.rating).toFixed(1) }) : "–"}><span className="block">{t("ratings_count", { n: a.ratings })}</span></Tile>
          <Tile k={t("time_to_accept")} v={time(a.accept_minutes)} /><Tile k={t("time_to_deliver")} v={time(a.deliver_minutes)} />
        </dl>
        <p className="mt-4 max-w-prose">{t("dashboard_note")}</p>
      </>}
    </Page>
  );
}
