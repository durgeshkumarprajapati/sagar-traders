import Link from "next/link";
import { dateOnly } from "@/lib/format";
import { pick, type Key, type T } from "@/lib/i18n";
import { addDays } from "@/lib/period";
import type { Locale } from "@/lib/types";

export type SupplierName = { id: string; name: string; name_hi: string };
export const periodText = (from: string, to: string, t: T, l: Locale) => (from ? (from === to ? dateOnly(from, l) : t("r_between", { a: dateOnly(from, l), b: dateOnly(to, l) })) : t("r_until", { b: dateOnly(to, l) }));

/** Date filter for the dashboards and reports. The admin can also pick a supplier. */
export function PeriodFilter({ suppliers, supplier, from, to, today, hidden, href, t, l }: {
  suppliers?: SupplierName[]; supplier?: string; from: string; to: string; today: string; hidden?: Record<string, string>; href: (o: Record<string, string | number>) => string; t: T; l: Locale;
}) {
  const ranges: [Key, string, string][] = [["r_today", today, today], ["r_week", addDays(today, -6), today], ["r_30", addDays(today, -29), today], ["r_month", `${today.slice(0, 8)}01`, today], ["r_all", "", today]];
  return (
    <>
      <form key={`${from}${to}${supplier}`} className={`panel mb-4 grid grid-cols-2 gap-4 lg:items-end ${suppliers ? "lg:grid-cols-[1.4fr_1fr_1fr_auto]" : "lg:grid-cols-[1fr_1fr_auto]"}`}>
        {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        {suppliers && <label className="col-span-2 font-semibold lg:col-span-1">{t("supplier")}<select className="input mt-1" name="sup" defaultValue={supplier}><option value="">{t("all_suppliers")}</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{pick(l, s.name, s.name_hi)}</option>)}</select></label>}
        <label className="min-w-0 font-semibold">{t("from_date")}<input className="input mt-1" type="date" name="from" defaultValue={from} max={today} /></label>
        <label className="min-w-0 font-semibold">{t("to_date")}<input className="input mt-1" type="date" name="to" defaultValue={to} max={today} /></label>
        <button type="submit" className="btn btn-main col-span-2 lg:col-span-1">{t("show")}</button>
      </form>
      <nav className="mb-6 flex flex-wrap gap-2" aria-label={t("quick_dates")}>{ranges.map(([k, a, b]) => <Link key={k} href={href({ from: a, to: b, page: 1 })} aria-current={from === a && to === b ? "true" : undefined} className="btn btn-small aria-[current]:border-white aria-[current]:bg-deep">{t(k)}</Link>)}</nav>
    </>
  );
}
