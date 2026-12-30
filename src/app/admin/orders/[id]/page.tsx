import { refund, resendInvoice } from "@/app/actions/orders";
import { ActionButton } from "@/components/form";
import { OrderMoves } from "@/components/order-moves";
import { Problems } from "@/components/problems";
import { Proofs } from "@/components/proofs";
import { AutoRefresh } from "@/components/shell";
import { Delivery, Items, Notice, Page, PaymentsPanel, Status, Timeline, Trip, Urgent, waited } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { env, live } from "@/lib/env";
import { money, waLink } from "@/lib/format";
import { pick, translator, type T } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { loadOrder, problemsOf } from "@/lib/orders";
import { Reassign } from "./reassign";

const Talk = ({ who, name, phone, text, t, main }: { who: string; name: string; phone: string; text: string; t: T; main?: boolean }) => (
  <div><p>{who}</p><p className="text-lg leading-tight font-bold">{name}</p><p className="num mb-2">+91 {phone}</p>
    <div className="flex flex-wrap gap-2"><a className={`btn ${main ? "btn-main" : ""}`} href={`tel:+91${phone}`} aria-label={t("call_name", { name })}>{t("call")}</a><a className="btn" target="_blank" rel="noreferrer" href={waLink(phone, text)} aria-label={t("wa_name", { name })}>WhatsApp</a></div></div>
);

export const generateMetadata = async () => ({ title: (await getT()).t("nav_orders") });
export default async function AdminOrder({ params }: PageProps<"/admin/orders/[id]">) {
  const { id } = await params;
  await requireRole("admin");
  const { t, l } = await getT();
  const { o, items, events, payments, proofs } = await loadOrder(id, null);
  const problems = await problemsOf(id);
  const pending = await run<{ id: string; rzp_refund_id: string | null }[]>(db().from("refunds").select("id,rzp_refund_id").eq("order_id", id).eq("status", "pending"));
  const link = `${env.appUrl}/api/invoice/${o.invoice_token}`, stuck = pending.some((r) => !r.rzp_refund_id);
  const stopped = o.status === "placed" || o.status === "rejected", canMove = ["placed", "accepted", "rejected"].includes(o.status) && o.refunded === 0, moves = events.filter((e) => e.status === "reassigned");
  const msg = (loc: "en" | "hi", name: string) => translator(loc)("wa_invoice", { name, no: o.order_no, inv: o.invoice_no ?? "", total: money(o.total), link });
  return (
    <Page title={<span className="num">{t("order_no", { no: o.order_no })}</span>} side={<span className="flex gap-2"><Status s={o.status} t={t} /><Urgent o={o} t={t} /></span>}>
      <AutoRefresh />
      <div className="mb-6 space-y-3 empty:hidden">
        {o.cancel_reason && <Notice>{t("reason_is", { r: o.cancel_reason })}</Notice>}
        {(o.refund_due > 0 || stuck) && <Notice><p className="mb-3">{stuck ? t("refund_retry_text") : t(o.status === "rejected" ? "refund_or_move" : "refund_due_text", { a: money(o.refund_due) })}</p><ActionButton className="btn btn-main" action={refund.bind(null, o.id)} confirm={t("refund_confirm", { name: o.contact_name })}>{stuck ? t("refund_retry") : t("refund_button", { a: money(o.refund_due) })}</ActionButton></Notice>}
        {!stuck && pending.length > 0 && <Notice>{t("refund_processing")}</Notice>}
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          {stopped && <section className="panel border-2 border-white">
            <h2>{o.status === "rejected" ? t("refused_by", { name: pick(l, o.supplier_name, o.supplier_name_hi) }) : t("no_answer_yet", { name: pick(l, o.supplier_name, o.supplier_name_hi) })}</h2>
            <p className="mt-1 max-w-prose">{o.waiting_since && `${t("waiting_for", { d: waited(o.waiting_since, t).text })} `}{t(o.status === "rejected" ? "refused_next" : "no_answer_next")}</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Talk who={t("client")} name={o.contact_name} phone={o.contact_phone} text={translator(o.customer_locale)("wa_client_supplier", { name: o.contact_name, no: o.order_no })} t={t} main />
              <Talk who={t("supplier")} name={pick(l, o.supplier_name, o.supplier_name_hi)} phone={o.supplier_phone} text={t("wa_supplier_answer", { no: o.order_no, items: pick(l, o.items_en, o.items_hi) })} t={t} />
            </div>
          </section>}
          {stopped && canMove && <Reassign o={o} items={items} t={t} l={l} />}
          <Problems list={problems} t={t} l={l} view="admin" />
          <Items o={o} items={items} t={t} l={l} view="admin" /><PaymentsPanel o={o} payments={payments} t={t} l={l} admin /><Proofs orderId={o.id} proofs={proofs} canAdd={["dispatched", "delivered"].includes(o.status)} t={t} l={l} />
        </div>
        <div className="space-y-6">
          <OrderMoves id={o.id} status={o.status} due={Math.max(o.total - (o.paid - o.refunded), 0)} admin />
          {o.invoice_token && <section className="panel space-y-3"><h2>{t("invoice")} <span className="num">{o.invoice_no}</span></h2>
            <p>{o.customer_sent_at && o.supplier_sent_at ? t("invoice_sent_both") : o.send_error ? t("invoice_failed") : t(live.whatsapp() ? "invoice_sending" : "invoice_manual")}</p>
            <a className="btn w-full" href={`/api/invoice/${o.invoice_token}`} target="_blank" rel="noreferrer">{t("open_invoice")}</a>
            {live.whatsapp() && !(o.customer_sent_at && o.supplier_sent_at) && <ActionButton className="btn btn-main w-full" action={resendInvoice.bind(null, o.id)}>{t("send_again")}</ActionButton>}
            <a className="btn w-full" target="_blank" rel="noreferrer" href={waLink(o.customer_phone, msg(o.customer_locale, o.customer_name))}>{t("wa_to_client")}</a>
            <a className="btn w-full" target="_blank" rel="noreferrer" href={waLink(o.supplier_phone, msg("en", o.supplier_name))}>{t("wa_to_supplier")}</a></section>}
          {canMove && !stopped && <Reassign o={o} items={items} t={t} l={l} />}
          <Trip o={o} t={t} />
          <Delivery o={o} t={t} l={l} contact />
          <section className="panel"><h2>{t("supplier")}</h2><p className="mt-1 text-lg font-bold">{o.supplier_name}</p><p className="num"><a className="link" href={`tel:+91${o.supplier_phone}`}>+91 {o.supplier_phone}</a></p></section>
          <section className="panel"><h2 className="mb-4">{t("progress")}</h2><Timeline o={o} events={events} t={t} l={l} />{moves.map((m) => <p key={m.id} className="mt-3">{t("moved_note", { note: m.note })}</p>)}</section>
        </div>
      </div>
    </Page>
  );
}
