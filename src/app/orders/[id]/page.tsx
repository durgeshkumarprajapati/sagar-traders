import Link from "next/link";
import { addReview, cancelOrder } from "@/app/actions/orders";
import { ActionButton, ActionForm, Area, Submit } from "@/components/form";
import { PayButton } from "@/components/pay";
import { PushToggle } from "@/components/pwa";
import { ProblemForm, Problems } from "@/components/problems";
import { Proofs } from "@/components/proofs";
import { RatingInput } from "@/components/rating-input";
import { AutoRefresh } from "@/components/shell";
import { Delivery, Items, Notice, Page, PaymentsPanel, Stars, Status, Timeline, Trip, Urgent } from "@/components/ui";
import { OrderAgain } from "@/components/order-again";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { env } from "@/lib/env";
import { money } from "@/lib/format";
import { pick } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { canReport, loadOrder, problemsOf } from "@/lib/orders";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_my_orders") });
export default async function OrderPage({ params }: PageProps<"/orders/[id]">) {
  const { id } = await params;
  const me = await requireRole("customer", `/orders/${id}`);
  const { t, l } = await getT();
  const { o, items, events, payments, proofs } = await loadOrder(id, { customer_id: me.id });
  const problems = await problemsOf(id);
  const review = o.status === "delivered" ? await run<{ rating: number; comment: string } | null>(db().from("reviews").select("rating,comment").eq("order_id", id).maybeSingle()) : null;
  const active = ["placed", "accepted", "dispatched"].includes(o.status), due = Math.max(o.total - (o.paid - o.refunded), 0), supplier = pick(l, o.supplier_name, o.supplier_name_hi);
  return (
    <Page title={<span className="num">{t("order_no", { no: o.order_no })}</span>} side={<span className="flex gap-2"><Status s={o.status} t={t} /><Urgent o={o} t={t} /></span>}>
      <AutoRefresh />
      {active && <PushToggle publicKey={env.vapid.publicKey} compact />}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="space-y-6">
          {o.status === "pending_payment" && <section className="panel border-2 border-white"><h2>{t("finish_payment")}</h2><p className="mt-1 mb-4">{t("finish_payment_text", { a: money(o.pay_now) })}</p><PayButton orderId={o.id}>{t("pay_amount", { a: money(o.pay_now) })}</PayButton></section>}
          {(o.status === "cancelled" || o.status === "rejected") && <Notice>{t(o.status === "rejected" ? "rejected_text" : "cancelled_text", { name: supplier })}{o.cancel_reason && ` ${t("reason_is", { r: o.cancel_reason })}`}{o.refund_due > 0 && ` ${t(o.status === "rejected" ? "rejected_next" : "refund_coming", { a: money(o.refund_due) })}`}{o.refunded > 0 && ` ${t("refund_on_way", { a: money(o.refunded) })}`}</Notice>}
          {o.status === "delivered" && (
            <section className="panel border-2 border-white">
              <h2>{t(review ? "your_rating" : "rate_title", { name: supplier })}</h2>
              {review ? <><Stars value={review.rating} t={t} />{review.comment && <p className="mt-1">{review.comment}</p>}</> :
                <ActionForm action={addReview.bind(null, o.id)} className="mt-2 space-y-4"><RatingInput /><Area name="comment" label={t("f_feedback")} placeholder={t("feedback_hint")} maxLength={1000} /><Submit>{t("send_rating")}</Submit></ActionForm>}
            </section>
          )}
          {events.some((e) => e.status === "reassigned") && active && <Notice>{t("supplier_changed", { name: supplier })}</Notice>}
          {active && <section className="panel flex flex-wrap items-center justify-between gap-4"><div className="max-w-[40ch]"><h2>{t("delivery_code")}</h2><p>{t("delivery_code_text")}</p></div><span className="rate text-5xl tracking-widest">{o.delivery_code}</span></section>}
          <Items o={o} items={items} t={t} l={l} view="client" />
          <PaymentsPanel o={o} payments={payments} t={t} l={l} />
          <Proofs orderId={o.id} proofs={proofs} canAdd={false} t={t} l={l} />
          <Problems list={problems} t={t} l={l} view="client" />
          {canReport(o, problems) && <ProblemForm orderId={o.id} t={t} />}
          {active && due >= 100 && <PayButton orderId={o.id} className="btn w-full">{t("pay_rest_online", { a: money(due) })}</PayButton>}
        </div>
        <div className="space-y-6">
          {o.status !== "pending_payment" && events.some((e) => e.status === "placed") && <section className="panel"><h2 className="mb-4">{t("progress")}</h2><Timeline o={o} events={events} t={t} l={l} /></section>}
          <Trip o={o} t={t} />
          <section className="panel"><h2>{t("supplier")}</h2><p className="mt-1 text-lg font-bold">{supplier}</p>{o.status !== "pending_payment" && <p className="mt-2"><a className="btn btn-small" href={`tel:+91${o.supplier_phone}`}>{t("call_supplier")}</a></p>}</section>
          <Delivery o={o} t={t} l={l} />
          {["delivered", "cancelled"].includes(o.status) && <div><OrderAgain id={o.id} className="btn w-full" /></div>}
          {o.invoice_token && <a className="btn btn-main w-full" href={`/api/invoice/${o.invoice_token}`} target="_blank" rel="noreferrer">{t("open_invoice")}</a>}
          {["placed", "pending_payment", "rejected"].includes(o.status) && <ActionButton action={cancelOrder.bind(null, o.id)} confirm={t(o.paid ? "cancel_confirm_paid" : "cancel_confirm")} className="btn w-full">{t("cancel_order")}</ActionButton>}
          <p><Link className="link" href="/about">{t("help_line")}</Link></p>
        </div>
      </div>
    </Page>
  );
}
