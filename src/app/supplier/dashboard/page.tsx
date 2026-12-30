import Link from "next/link";
import { Results } from "@/components/instant";
import { Bones } from "@/components/skeleton";
import { Columns } from "@/components/charts";
import { Bars, Change, Tile } from "@/components/dashboard-parts";
import { PeriodFilter, periodText } from "@/components/period-filter";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { rpc } from "@/lib/db";
import { money, qtyText, todayIST } from "@/lib/format";
import { pick, unitFor } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { addDays, daysBetween, readPeriod } from "@/lib/period";
import type { SettlementDue, SupplierNumbers } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_dashboard") });

/** The supplier's own numbers, at their own rate. Commission and client prices never appear here. */
export default async function SupplierDashboard({ searchParams }: PageProps<"/supplier/dashboard">) {
  const me = await requireRole("supplier", "/supplier/dashboard");
  const { t, l } = await getT(), { from, to, today } = readPeriod(await searchParams, addDays(todayIST(), -29)), length = from ? daysBetween(from, to) : 0;
  const numbers = (a: string | null, b: string) => rpc<SupplierNumbers>("supplier_dashboard", { p_supplier: me.supplier_id, p_from: a, p_to: b });
  const [r, before, due] = await Promise.all([numbers(from || null, to), from ? numbers(addDays(from, -length), addDays(from, -1)) : null, rpc<SettlementDue[]>("settlement_due", { p_until: today })]);
  const mine = due.find((d) => d.supplier_id === me.supplier_id)?.net_amount ?? 0;
  const href = (o: Record<string, string | number>) => `/supplier/dashboard?${new URLSearchParams(Object.entries({ from, to, ...o }).filter(([k]) => k !== "page").map(([k, v]) => [k, String(v)]))}`;

  // Every day in the period, including quiet ones. Long periods are grouped by month.
  const start = from || r.first_day || to, monthly = daysBetween(start, to) > 62, sums = new Map<string, { earned: number; delivered: number }>();
  for (let d = start; d <= to; d = addDays(d, 1)) sums.set(monthly ? d.slice(0, 7) : d, { earned: 0, delivered: 0 });
  for (const d of r.by_day) { const s = sums.get(monthly ? d.day.slice(0, 7) : d.day); if (s) { s.earned += d.earned; s.delivered += d.delivered; } }
  const name = new Intl.DateTimeFormat(l === "hi" ? "hi-IN-u-nu-latn" : "en-IN", { timeZone: "UTC", ...(monthly ? { month: "short", year: "numeric" } : { day: "numeric", month: "short" }) });
  const series = [...sums].map(([d, s]) => ({ label: name.format(new Date(monthly ? `${d}-01` : d)), ...s }));
  const m = r.accept_minutes, nothing = t("nothing_in_dates");
  return (
    <Page title={t("nav_dashboard")} side={<Link className="btn" href="/supplier/payouts">{t("nav_payouts")}</Link>}>
      <PeriodFilter {...{ from, to, today, href, t, l }} />
      <Results wait={<Bones kind="dash" />}>
      <p className="mb-4 text-lg font-semibold">{periodText(from, to, t, l)}{before && `. ${t("compared_with", { n: length })}`}</p>
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <Tile k={t("you_earned")} v={money(r.earned)}><Change now={r.earned} before={before?.earned ?? null} t={t} /></Tile>
        <Tile k={t("orders_delivered")} v={r.delivered}><Change now={r.delivered} before={before?.delivered ?? null} t={t} /></Tile>
        <Tile k={t("orders_received")} v={r.received}><Change now={r.received} before={before?.received ?? null} t={t} /></Tile>
        <Tile k={t("orders_you_refused")} v={r.refused} />
        <Tile k={t("time_to_accept")} v={m === null ? "–" : m < 60 ? t("dur_min", { n: Math.max(1, m) }) : m < 2880 ? t("dur_hr", { n: Math.round(m / 60) }) : t("dur_day", { n: Math.round(m / 1440) })} />
        <Tile k={t("average_rating")} v={r.ratings ? t("out_of_five", { n: Number(r.rating).toFixed(1) }) : "–"}><span className="block">{t("ratings_count", { n: r.ratings })}</span></Tile>
      </dl>
      <p className="panel mt-4 flex flex-wrap items-baseline justify-between gap-x-4 border-2 border-white"><span>{t(mine < 0 ? "you_owe" : "waiting_payout")}</span><span className="rate text-2xl">{money(Math.abs(mine))}</span></p>
      {r.delivered ? <>
        <div className="mt-4 grid gap-4 lg:grid-cols-2"><Columns title={t(monthly ? "earned_by_month" : "earned_by_day")} kind="money" points={series.map((s) => ({ label: s.label, value: s.earned }))} /><Columns title={t(monthly ? "delivered_by_month" : "delivered_by_day")} kind="count" points={series.map((s) => ({ label: s.label, value: s.delivered }))} /></div>
        <div className="mt-4"><Bars title={t("top_materials")} empty={nothing} rows={r.materials.map((x) => ({ key: x.name_en + x.unit, label: pick(l, x.name_en, x.name_hi), note: `${qtyText(x.qty)} ${unitFor(t, x.unit, x.qty)}`, value: x.value, text: money(x.value) }))} /></div>
      </> : <div className="mt-4"><Empty text={t("no_deliveries_dates")} /></div>}
      <p className="mt-2 max-w-prose">{t("supplier_dashboard_note")}</p>
      </Results>
    </Page>
  );
}
