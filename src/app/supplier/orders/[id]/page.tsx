import { OrderMoves } from "@/components/order-moves";
import { Problems } from "@/components/problems";
import { Proofs } from "@/components/proofs";
import { AutoRefresh } from "@/components/shell";
import { Delivery, Items, Notice, Page, Status, Timeline, Trip, Urgent } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getT } from "@/lib/locale";
import { loadOrder, problemsOf } from "@/lib/orders";
import { notFound } from "next/navigation";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_orders") });
export default async function SupplierOrder({ params }: PageProps<"/supplier/orders/[id]">) {
  const { id } = await params, me = await requireRole("supplier");
  const { t, l } = await getT();
  const { o, items, events, proofs } = await loadOrder(id, { supplier_id: me.supplier_id! });
  if (!o.placed_at) notFound();
  const problems = await problemsOf(id);
  return (
    <Page title={<span className="num">{t("order_no", { no: o.order_no })}</span>} side={<span className="flex gap-2"><Status s={o.status} t={t} /><Urgent o={o} t={t} /></span>}>
      <AutoRefresh />
      {o.cancel_reason && <div className="mb-6"><Notice>{t("reason_is", { r: o.cancel_reason })}</Notice></div>}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="space-y-6"><Problems list={problems} t={t} l={l} view="supplier" /><Delivery o={o} t={t} l={l} contact /><Items o={o} items={items} t={t} l={l} view="supplier" /><Proofs orderId={o.id} proofs={proofs} canAdd={["dispatched", "delivered"].includes(o.status)} t={t} l={l} /></div>
        <div className="space-y-6"><OrderMoves id={o.id} status={o.status} due={Math.max(o.total - (o.paid - o.refunded), 0)} admin={false} /><Trip o={o} t={t} /><section className="panel"><h2 className="mb-4">{t("progress")}</h2><Timeline o={o} events={events} t={t} l={l} /></section>
          {o.invoice_token && <a className="btn w-full" href={`/api/invoice/${o.invoice_token}`} target="_blank" rel="noreferrer">{t("open_invoice")}</a>}</div>
      </div>
    </Page>
  );
}
