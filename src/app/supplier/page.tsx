import { PushToggle } from "@/components/pwa";
import { AutoRefresh } from "@/components/shell";
import { Empty, OrderRows, Page, Urgent } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { env } from "@/lib/env";
import { dateTime, qtyText } from "@/lib/format";
import { pick, unitFor } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { refusedBy } from "@/lib/orders";
import type { OrderRow } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_orders") });
export default async function SupplierHome() {
  const me = await requireRole("supplier", "/supplier");
  const { t, l } = await getT();
  const [all, refused] = await Promise.all([run<OrderRow[]>(db().from("order_list").select("*").eq("supplier_id", me.supplier_id!).neq("status", "pending_payment").not("placed_at", "is", null).order("placed_at", { ascending: false }).limit(200)), refusedBy(me.supplier_id!)]);
  const said = new Set(refused.map((r) => r.order.id)); // these have their own list below
  const rank = (o: OrderRow) => (o.delivery_type === "urgent" ? 0 : 1);
  const fresh = all.filter((o) => o.status === "placed").sort((a, b) => rank(a) - rank(b)), open = all.filter((o) => ["accepted", "dispatched"].includes(o.status)).sort((a, b) => rank(a) - rank(b)), rest = all.filter((o) => o.status === "delivered" || (o.status === "cancelled" && !said.has(o.id)) || (o.status === "rejected" && !said.has(o.id)));
  return (
    <Page title={t("nav_orders")} side={refused.length > 0 && <a className="btn btn-small" href="#refused">{t("refused_orders", { n: refused.length })}</a>}>
      <AutoRefresh /><PushToggle publicKey={env.vapid.publicKey} compact />
      {!all.length && !refused.length && <Empty text={t("supplier_no_orders")} />}
      <div className="space-y-8">{([["new_orders", fresh], ["open_orders", open], ["past_orders", rest]] as const).map(([k, list]) => list.length > 0 && <section key={k}><h2 className="mb-3">{t(k, { n: list.length })}</h2><OrderRows orders={list} base="/supplier/orders" t={t} l={l} show="client" /></section>)}
        {refused.length > 0 && <section id="refused" className="scroll-mt-36"><h2 className="mb-1">{t("refused_orders", { n: refused.length })}</h2><p className="mb-3 max-w-prose">{t("refused_orders_help")}</p>
          <ul className="rows panel py-0">{refused.map((r) => <li key={r.id} className="grid gap-x-4 gap-y-1 py-4 sm:grid-cols-[1fr_auto]">
            <span className="flex flex-wrap items-center gap-2"><b className="num text-lg">{r.order.order_no}</b><span className="tag tag-quiet">{t("you_refused")}</span><Urgent o={r.order} t={t} /></span>
            <span className="num sm:text-right">{dateTime(r.at, l)}</span>
            <span className="sm:col-span-2">{r.items.map((i) => `${pick(l, i.name_en, i.name_hi)}, ${qtyText(i.qty)} ${unitFor(t, i.unit, i.qty)}`).join("; ")}</span>
            <span className="sm:col-span-2">{t("city_line", { pin: r.order.pincode })}{r.reason && <span className="block wrap-anywhere">{t("reason_is", { r: r.reason })}</span>}</span></li>)}</ul></section>}
      </div>
    </Page>
  );
}
