import Link from "next/link";
import { Results } from "@/components/instant";
import { Bones } from "@/components/skeleton";
import { PeriodFilter, periodText, type SupplierName } from "@/components/period-filter";
import { SettlementTable } from "@/components/settlement-table";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, rpc, run } from "@/lib/db";
import { dateOnly, dateTime, money, todayIST } from "@/lib/format";
import { pick, type T } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { readPeriod } from "@/lib/period";
import type { Payment, Report, Settlement } from "@/lib/types";

type PayRow = Pick<Payment, "id" | "kind" | "amount" | "method" | "rzp_payment_id" | "gateway_fee" | "refunded" | "collected_by"> & {
  captured_at: string; order_id: string; order_no: string; contact_name: string; contact_phone: string; supplier_name: string; supplier_name_hi: string;
};
const TABS = ["summary", "payments", "settlements"] as const;
const SIZE = 50;

const Fact = ({ k, v }: { k: string; v: string | number }) => <div className="min-w-0"><dt>{k}</dt><dd className="rate text-[clamp(1.15rem,5.2vw,1.5rem)]">{v}</dd></div>;
function Pages({ page, more, href, t }: { page: number; more: boolean; href: (p: number) => string; t: T }) {
  return <div className="mt-4 flex gap-2">{page > 1 && <Link className="btn" href={href(page - 1)}>{t("newer")}</Link>}{more && <Link className="btn" href={href(page + 1)}>{t("older")}</Link>}</div>;
}

export const generateMetadata = async () => ({ title: (await getT()).t("nav_reports") });

export default async function Reports({ searchParams }: PageProps<"/admin/reports">) {
  await requireRole("admin", "/admin/reports");
  const { t, l } = await getT(), sp = await searchParams, { from, to, today } = readPeriod(sp, `${todayIST().slice(0, 8)}01`);
  const tab = TABS.find((x) => x === sp.tab) ?? "summary", page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const supplier = /^[0-9a-f-]{36}$/.test(String(sp.sup)) ? String(sp.sup) : "";
  const start = from ? `${from}T00:00:00+05:30` : "2000-01-01T00:00:00+05:30", end = `${to}T23:59:59.999+05:30`;
  const href = (o: Record<string, string | number>) => `/admin/reports?${new URLSearchParams(Object.entries({ tab, sup: supplier, from, to, ...o }).map(([k, v]) => [k, String(v)]))}`;

  let payments = db().from("payment_list").select("*").gte("captured_at", start).lte("captured_at", end).order("captured_at", { ascending: false }).range((page - 1) * SIZE, page * SIZE);
  let settled = db().from("settlements").select("*").gte("created_at", start).lte("created_at", end).order("created_at", { ascending: false }).range((page - 1) * SIZE, page * SIZE);
  if (supplier) { payments = payments.eq("supplier_id", supplier); settled = settled.eq("supplier_id", supplier); }
  const args = { p_supplier: supplier || null };
  const [suppliers, r, all, pays, sets] = await Promise.all([
    run<SupplierName[]>(db().from("suppliers").select("id,name,name_hi").order("name")),
    rpc<Report>("admin_report", { ...args, p_from: from || null, p_to: to }), rpc<Report>("admin_report", { ...args, p_from: null, p_to: today }),
    tab === "payments" ? run<PayRow[]>(payments) : [], tab === "settlements" ? run<Settlement[]>(settled) : [],
  ]);
  const chosen = suppliers.find((s) => s.id === supplier);

  return (
    <Page title={t("nav_reports")}>
      <section className="panel mb-6 border-2 border-white">
        <h2>{t("till_today")}{chosen && `: ${pick(l, chosen.name, chosen.name_hi)}`}</h2>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4">
          <Fact k={t("total_commission")} v={money(all.commission)} /><Fact k={t("after_fee")} v={money(all.commission - all.fee)} />
          <Fact k={t("orders_received")} v={all.orders} /><Fact k={t("orders_delivered")} v={all.delivered} />
        </dl>
      </section>

      <PeriodFilter {...{ suppliers, supplier, from, to, today, href, t, l }} hidden={{ tab }} />

      <nav className="mb-5 flex gap-1 overflow-x-auto border-b-2 border-white" aria-label={t("nav_reports")}>{TABS.map((x) => <Link key={x} href={href({ tab: x, page: 1 })} aria-current={x === tab ? "page" : undefined} className="rounded-t-md px-4 pt-2.5 pb-2 font-semibold whitespace-nowrap hover:bg-lift aria-[current]:bg-board aria-[current]:font-bold">{t(`rt_${x}`)}</Link>)}</nav>
      <Results wait={<Bones kind="dash" />}>
      <p className="mb-4 text-lg font-semibold">{periodText(from, to, t, l)}</p>

      {tab === "summary" && <div className="space-y-8">
        <section><h2 className="mb-1">{t("by_supplier")}</h2><p className="mb-3 max-w-prose">{t("by_supplier_help")}</p>
          <div className="panel overflow-x-auto p-0"><table className="table"><thead><tr><th>{t("supplier")}</th><th className="r">{t("commission")}</th><th className="r">{t("orders_received")}</th><th className="r">{t("order_value")}</th><th className="r">{t("orders_delivered")}</th><th className="r">{t("orders_refused")}</th><th className="r">{t("after_fee")}</th></tr></thead>
            <tbody>{r.by_supplier.map((s) => <tr key={s.id}><td className="min-w-32"><Link className="link font-semibold" href={`/admin/orders?sup=${s.id}`}>{pick(l, s.name, s.name_hi)}</Link></td><td data-l={t("commission")} className="r rate">{money(s.commission)}</td><td data-l={t("orders_received")} className="r num">{s.orders}</td><td data-l={t("order_value")} className="r num">{money(s.value)}</td><td data-l={t("orders_delivered")} className="r num">{s.delivered}</td><td data-l={t("orders_refused")} className="r num">{s.refused}</td><td data-l={t("after_fee")} className="r num">{money(s.commission - s.fee)}</td></tr>)}</tbody>
            {r.by_supplier.length > 1 && <tfoot><tr className="font-bold"><td>{t("total")}</td><td data-l={t("commission")} className="r rate">{money(r.commission)}</td><td data-l={t("orders_received")} className="r num">{r.orders}</td><td data-l={t("order_value")} className="r num">{money(r.value)}</td><td data-l={t("orders_delivered")} className="r num">{r.delivered}</td><td data-l={t("orders_refused")} className="r num">{r.refused}</td><td data-l={t("after_fee")} className="r num">{money(r.commission - r.fee)}</td></tr></tfoot>}</table></div></section>
        <section><h2 className="mb-1">{t("by_day")}</h2><p className="mb-3 max-w-prose">{t("by_day_help")}</p>
          {r.by_day.length ? <div className="panel overflow-x-auto p-0"><table className="table"><thead><tr><th>{t("date")}</th><th className="r">{t("commission")}</th><th className="r">{t("orders_received")}</th><th className="r">{t("order_value")}</th><th className="r">{t("orders_delivered")}</th><th className="r">{t("gateway_fee")}</th><th className="r">{t("after_fee")}</th></tr></thead>
            <tbody>{r.by_day.map((d) => <tr key={d.day}><td className="num">{dateOnly(d.day, l)}</td><td data-l={t("commission")} className="r rate">{money(d.commission)}</td><td data-l={t("orders_received")} className="r num">{d.orders}</td><td data-l={t("order_value")} className="r num">{money(d.value)}</td><td data-l={t("orders_delivered")} className="r num">{d.delivered}</td><td data-l={t("gateway_fee")} className="r num">{money(-d.fee)}</td><td data-l={t("after_fee")} className="r num">{money(d.commission - d.fee)}</td></tr>)}</tbody>
            <tfoot><tr className="font-bold"><td>{t("total")}</td><td data-l={t("commission")} className="r rate">{money(r.commission)}</td><td data-l={t("orders_received")} className="r num">{r.orders}</td><td data-l={t("order_value")} className="r num">{money(r.value)}</td><td data-l={t("orders_delivered")} className="r num">{r.delivered}</td><td data-l={t("gateway_fee")} className="r num">{money(-r.fee)}</td><td data-l={t("after_fee")} className="r num">{money(r.commission - r.fee)}</td></tr></tfoot></table></div> : <Empty text={t("nothing_in_dates")} />}</section>
      </div>}

      {tab === "payments" && <>
        <dl className="panel mb-5 grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4"><Fact k={t("s_online")} v={money(r.online)} /><Fact k={t("s_cash")} v={money(r.cash)} /><Fact k={t("refunded")} v={money(r.refunded)} /><Fact k={t("gateway_fee")} v={money(r.pay_fee)} /></dl>
        {pays.length ? <div className="panel overflow-x-auto p-0"><table className="table"><thead><tr><th>{t("date")}</th><th>{t("order")}</th><th>{t("client")}</th><th>{t("supplier")}</th><th>{t("payment")}</th><th className="r">{t("amount")}</th><th className="r">{t("refunded")}</th><th className="r">{t("gateway_fee")}</th></tr></thead>
          <tbody>{pays.slice(0, SIZE).map((p) => <tr key={p.id}><td className="num">{dateTime(p.captured_at, l)}</td><td data-l={t("order")}><Link className="link num font-semibold" href={`/admin/orders/${p.order_id}`}>{p.order_no}</Link></td><td data-l={t("client")}>{p.contact_name}<span className="num block">+91 {p.contact_phone}</span></td><td data-l={t("supplier")}>{pick(l, p.supplier_name, p.supplier_name_hi)}</td>
            <td data-l={t("payment")}><b>{t(`pay_${p.kind}`)}</b><span className="block wrap-anywhere">{p.kind === "cash" ? t(p.collected_by === "supplier" ? "cash_with_supplier" : "cash_with_us") : `${p.method.toUpperCase()} ${p.rzp_payment_id ?? ""}`}</span></td>
            <td data-l={t("amount")} className="r rate">{money(p.amount)}</td><td data-l={t("refunded")} className="r num">{p.refunded ? money(p.refunded) : "–"}</td><td data-l={t("gateway_fee")} className="r num">{p.gateway_fee ? money(p.gateway_fee) : "–"}</td></tr>)}</tbody></table></div> : <Empty text={t("nothing_in_dates")} />}
        <Pages page={page} more={pays.length > SIZE} href={(p) => href({ page: p })} t={t} />
      </>}

      {tab === "settlements" && <>
        <dl className="panel mb-5 grid grid-cols-2 gap-x-6 gap-y-3"><Fact k={t("settled_total")} v={money(r.settled)} /><Fact k={t("settled_count")} v={r.settlements} /></dl>
        {sets.length ? <SettlementTable rows={sets.slice(0, SIZE)} names={new Map(suppliers.map((s) => [s.id, pick(l, s.name, s.name_hi)]))} t={t} l={l} /> : <Empty text={t("nothing_in_dates")} />}
        <Pages page={page} more={sets.length > SIZE} href={(p) => href({ page: p })} t={t} />
        <p className="mt-4"><Link className="link font-semibold" href="/admin/settlements">{t("open_settlement")}</Link></p>
      </>}
      </Results>
    </Page>
  );
}
