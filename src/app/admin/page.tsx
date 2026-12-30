import Link from "next/link";
import { PushToggle } from "@/components/pwa";
import { AutoRefresh } from "@/components/auto-refresh";
import { Empty, Notice, OrderRows, Page, waited } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, rpc, run } from "@/lib/db";
import { env, live } from "@/lib/env";
import { dateOnly, money, todayIST } from "@/lib/format";
import { getT } from "@/lib/locale";
import { getSettings } from "@/lib/settings";
import type { Key } from "@/lib/i18n";
import type { OrderRow, Report } from "@/lib/types";

type Stats = Record<"orders" | "order_value" | "urgent_open" | "waiting" | "delivered" | "commission" | "gateway_fee" | "received_online" | "received_cash" | "to_settle" | "refund_due", number>;
const Num = ({ k, v }: { k: string; v: string | number }) => <div className="flex items-baseline justify-between gap-4 py-2"><dt>{k}</dt><dd className="rate text-xl">{v}</dd></div>;
export const generateMetadata = async () => ({ title: (await getT()).t("nav_today") });

export default async function Dashboard() {
  await requireRole("admin", "/admin");
  const { t, l } = await getT();
  const [d, active, refused, all, waiting, s, bulk, problems] = await Promise.all([rpc<Stats>("admin_dashboard", { p_day: todayIST() }), run<OrderRow[]>(db().from("order_list").select("*").in("status", ["placed", "accepted", "dispatched"]).order("placed_at", { ascending: false }).limit(50)),
    run<OrderRow[]>(db().from("order_list").select("*").eq("status", "rejected").gt("refund_due", 0).limit(50)), rpc<Report>("admin_report", { p_from: null, p_to: todayIST() }), db().from("offer_requests").select("id", { count: "exact", head: true }).eq("status", "pending"), getSettings(),
    db().from("bulk_request_list").select("id", { count: "exact", head: true }).eq("status", "open").gt("quotes_waiting", 0).is("order_id", null), db().from("order_problems").select("id", { count: "exact", head: true }).eq("status", "open")]);
  const late = (o: OrderRow) => !!o.waiting_since && waited(o.waiting_since, t, o.delivery_type === "urgent").late, silent = active.filter(late).length;
  const first = (o: OrderRow) => (o.status === "rejected" ? 2 : late(o) ? 1 : 0);
  const open = [...refused, ...active].sort((a, b) => first(b) - first(a) || Number(b.delivery_type === "urgent") - Number(a.delivery_type === "urgent"));
  const net = d.commission - d.gateway_fee;
  const missing: Key[] = [];
  if (!live.razorpay()) missing.push("setup_razorpay"); else if (!live.webhook()) missing.push("setup_webhook");
  if (!live.push()) missing.push("setup_push"); if (!live.mail()) missing.push("setup_mail"); if (!live.whatsapp()) missing.push("setup_whatsapp"); if (!live.cron()) missing.push("setup_cron");
  if (!s.address_en || !s.phone) missing.push("setup_business"); if (!s.gstin) missing.push("setup_gstin");
  return (
    <Page title={t("nav_today")} side={<span className="flex flex-wrap items-center gap-x-4 gap-y-2"><span className="num">{dateOnly(new Date().toISOString(), l)}</span><Link className="btn btn-small" href="/admin/dashboard">{t("nav_dashboard")}</Link></span>}>
      <AutoRefresh /><PushToggle publicKey={env.vapid.publicKey} compact />
      <div className="mb-6 space-y-3">
        {live.razorpayTest() && <Notice>{t("test_mode")}</Notice>}
        {!!waiting.count && <Notice>{t("requests_waiting", { n: waiting.count })} <Link className="link font-semibold" href="/admin/requests">{t("open_them")}</Link></Notice>}
        {!!problems.count && <Notice>{t("problems_waiting", { n: problems.count })} <Link className="link font-semibold" href="/admin/problems">{t("open_them")}</Link></Notice>}
        {!!bulk.count && <Notice>{t("bulk_waiting", { n: bulk.count })} <Link className="link font-semibold" href="/admin/bulk">{t("open_them")}</Link></Notice>}
        {silent > 0 && <Notice>{t("silent_orders", { n: silent })} <Link className="link font-semibold" href="/admin/orders?s=placed">{t("open_them")}</Link></Notice>}
        {d.refund_due > 0 && <Notice>{t("refunds_waiting", { n: d.refund_due })} <Link className="link font-semibold" href="/admin/orders?s=refund">{t("open_them")}</Link></Notice>}
        {missing.length > 0 && <details className="panel"><summary className="font-semibold">{t("setup_left", { n: missing.length })}</summary><ul className="mt-2 list-disc space-y-1 pl-6">{missing.map((k) => <li key={k}>{t(k)}</li>)}</ul></details>}
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_21rem] lg:items-start">
        <section><h2 className="mb-3">{t("needs_attention", { n: open.length })}</h2>{open.length ? <OrderRows orders={open} base="/admin/orders" t={t} l={l} show="both" /> : <Empty text={t("no_open_orders")} />}</section>
        <aside className="panel"><h2>{t("today_numbers")}</h2>
          <dl className="rows mt-1"><Num k={t("s_orders")} v={d.orders} /><Num k={t("s_value")} v={money(d.order_value)} /><Num k={t("s_waiting")} v={d.waiting} /><Num k={t("s_urgent")} v={d.urgent_open} /><Num k={t("s_delivered")} v={d.delivered} /><Num k={t("s_online")} v={money(d.received_online)} /><Num k={t("s_cash")} v={money(d.received_cash)} /><Num k={t("s_commission")} v={money(d.commission)} /><Num k={t("s_gateway")} v={money(-d.gateway_fee)} /></dl>
          <div className="mt-1 border-t-2 border-white pt-3"><p>{t("s_net")}</p><p className="rate text-4xl">{money(net)}</p>{net < 0 && <p className="mt-1">{t("s_net_loss")}</p>}</div>
          <div className="mt-3 border-t border-line pt-3"><p>{t("commission_till_today")}</p><p className="rate text-2xl">{money(all.commission)}</p><Link className="link font-semibold" href="/admin/reports">{t("open_reports")}</Link></div>
          <Link href="/admin/settlements" className="btn btn-main mt-4 w-full">{t("settle_amount", { a: money(d.to_settle) })}</Link>
        </aside>
      </div>
    </Page>
  );
}
