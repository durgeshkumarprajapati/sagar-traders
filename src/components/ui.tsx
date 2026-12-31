import Link from "next/link";
import { Star, WarnIcon } from "./icons";
import { dateTime, money, qtyText, waLink } from "@/lib/format";
import { deliverText } from "@/lib/deliver";
import { pick, unitFor, type Key, type T } from "@/lib/i18n";
import type { Locale, OrderEvent, OrderItem, OrderRow, OrderStatus, Payment } from "@/lib/types";

export const Page = ({ title, children, side, wide }: { title: React.ReactNode; children: React.ReactNode; side?: React.ReactNode; wide?: boolean }) => (
  <div className={`mx-auto px-4 py-6 md:py-9 ${wide === false ? "max-w-2xl" : "max-w-6xl"}`}>
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><h1>{title}</h1>{side}</div>
    {children}
  </div>
);
export const Empty = ({ text, href, cta }: { text: string; href?: string; cta?: string }) => (
  <div className="panel py-9"><p className="max-w-prose text-lg">{text}</p>{href && <Link href={href} className="btn btn-main mt-4">{cta}</Link>}</div>
);
export const Notice = ({ children }: { children: React.ReactNode }) => (
  <div className="flex items-start gap-3 rounded-md border-l-4 border-warn bg-deep px-4 py-3"><WarnIcon className="mt-0.5 size-5" /><div>{children}</div></div>
);
export function Rating({ value, count, t }: { value: number; count: number; t: T }) {
  if (!count) return <span>{t("no_ratings")}</span>;
  return <span className="inline-flex items-center gap-1 whitespace-nowrap"><Star on className="size-4" /><b className="num">{Number(value).toFixed(1)}</b><span className="num">({count})</span></span>;
}
export const Stars = ({ value, t }: { value: number; t: T }) => (
  <span className="inline-flex" role="img" aria-label={t("stars_of_five", { n: value })}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} on={n <= value} />)}</span>
);

/** How long a supplier has had an order without answering, and whether that is too long. */
export function waited(since: string, t: T, urgent = false) {
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 60000));
  return { late: m >= (urgent ? 15 : 30), text: m < 60 ? t("dur_min", { n: m }) : m < 2880 ? t("dur_hr", { n: Math.floor(m / 60) }) : t("dur_day", { n: Math.floor(m / 1440) }) };
}

export const statusKey = (s: OrderStatus) => `st_${s}` as Key;
export const Status = ({ s, t }: { s: OrderStatus; t: T }) => <span className={`tag ${["placed", "accepted", "dispatched"].includes(s) ? "tag-solid" : "tag-quiet"}`}>{t(statusKey(s))}</span>;
export const Urgent = ({ o, t }: { o: Pick<OrderRow, "delivery_type">; t: T }) => (o.delivery_type === "urgent" ? <span className="tag tag-solid border-warn">{t("urgent")}</span> : null);

export function OrderRows({ orders, base, t, l, show, action }: { orders: OrderRow[]; base: string; t: T; l: Locale; show: "client" | "supplier" | "both"; action?: (o: OrderRow) => React.ReactNode }) {
  return (
    <ul className="rows panel py-0">
      {orders.map((o) => (
        <li key={o.id}>
          <Link href={`${base}/${o.id}`} className="-mx-4 grid gap-x-4 gap-y-1 px-4 py-4 hover:bg-lift sm:grid-cols-[1fr_auto]">
            <span className="flex flex-wrap items-center gap-2"><b className="num text-lg">{o.order_no}</b><Status s={o.status} t={t} /><Urgent o={o} t={t} />{show === "both" && o.waiting_since && waited(o.waiting_since, t, o.delivery_type === "urgent").late && <span className="tag border-warn">{t("no_answer_tag", { d: waited(o.waiting_since, t).text })}</span>}{o.refund_due > 0 && show === "both" && <span className="tag border-warn">{t("refund_due_tag")}</span>}</span>
            <span className="rate text-xl sm:text-right">{money(show === "client" ? o.supplier_total + o.supplier_delivery_fee : o.total)}</span>
            <span className="line-clamp-2">{pick(l, o.items_en, o.items_hi)}</span>
            <span className="num sm:text-right">{dateTime(o.placed_at ?? o.created_at, l)}</span>
            <span>{show !== "client" && t("from_supplier", { name: pick(l, o.supplier_name, o.supplier_name_hi) })}{show === "both" && ", "}{show !== "supplier" && t("for_client", { name: o.contact_name, phone: o.contact_phone })}</span>
            {o.deliver_on && ["placed", "accepted", "dispatched"].includes(o.status) && <b className="sm:col-span-2">{t("deliver_on", { d: deliverText(o, t, l) })}</b>}
          </Link>
          {action?.(o)}
        </li>
      ))}
    </ul>
  );
}

const STEPS: OrderStatus[] = ["placed", "accepted", "dispatched", "delivered"];
export function Timeline({ o, events, t, l }: { o: OrderRow; events: OrderEvent[]; t: T; l: Locale }) {
  // After an order moves to another supplier, only the new supplier's steps count.
  const moved = events.findLastIndex((e) => e.status === "reassigned");
  const at = (s: OrderStatus) => events.findLast((e, i) => e.status === s && (s === "placed" || i > moved))?.created_at;
  const stopped = o.status === "cancelled" || o.status === "rejected";
  const steps = stopped ? [...STEPS.filter((s) => at(s)), o.status] : STEPS;
  return (
    <ol className="space-y-0">
      {steps.map((s, i) => {
        const time = at(s);
        return (
          <li key={s} className="relative flex gap-3 pb-5 last:pb-0" aria-current={o.status === s ? "step" : undefined}>
            {i < steps.length - 1 && <span className={`absolute top-5 bottom-[-.3rem] left-[.56rem] w-0.5 ${at(steps[i + 1]) ? "bg-white" : "bg-line"}`} />}
            <span className={`relative mt-1 size-5 shrink-0 rounded-full border-2 border-white ${time ? "bg-white" : "bg-board"}`} />
            <span><b className={o.status === s ? "text-lg" : "font-semibold"}>{t(statusKey(s))}</b>{time && <span className="num block">{dateTime(time, l)}</span>}</span>
          </li>
        );
      })}
    </ol>
  );
}

const Row = ({ k, v, big }: { k: string; v: number; big?: boolean }) => <div className={`flex justify-between gap-4 py-1 ${big ? "text-xl font-bold" : ""}`}><span>{k}</span><span className="rate">{money(v)}</span></div>;

/** Vehicle and driver, once the material has left. */
export function Trip({ o, t }: { o: OrderRow; t: T }) {
  if (!o.vehicle_no) return null;
  return (
    <section className="panel">
      <h2>{t("vehicle")}</h2>
      <p className="num mt-1 text-xl font-bold">{o.vehicle_no}</p>
      {o.driver_name && <p>{o.driver_name}</p>}
      <p className="mt-2"><a className="btn btn-small" href={`tel:+91${o.driver_phone}`}>{t("call_driver", { phone: o.driver_phone })}</a></p>
    </section>
  );
}

export function Items({ o, items, t, l, view }: { o: OrderRow; items: OrderItem[]; t: T; l: Locale; view: "client" | "supplier" | "admin" }) {
  const sup = view === "supplier";
  return (
    <section className="panel">
      <h2 className="mb-2">{t("materials")}</h2>
      <ul className="rows">
        {items.map((i) => (
          <li key={i.id} className="flex justify-between gap-4 py-3">
            <span><b>{pick(l, i.name_en, i.name_hi)}</b><span className="num block">{qtyText(i.qty)} {unitFor(t, i.unit, i.qty)} × {money(sup ? i.supplier_rate : i.sell_price)}</span>
              {view === "admin" && <span className="block">{t("rate_split", { rate: money(i.supplier_rate), comm: money(i.commission) })}</span>}</span>
            <span className="rate">{money(sup ? i.line_supplier : i.line_total)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2 border-t-2 border-white pt-2">
        <Row k={t("material_total")} v={sup ? o.supplier_total : o.items_total} />
        <Row k={t(o.delivery_type === "urgent" ? "delivery_urgent" : "delivery_normal")} v={sup ? o.supplier_delivery_fee : o.delivery_fee} />
        {!sup && o.discount > 0 && <Row k={t(`off_${o.offer_code || "loyal"}` as Key)} v={-o.discount} />}
        <Row k={t(sup ? "you_receive" : "total")} v={sup ? o.supplier_total + o.supplier_delivery_fee : o.total} big />
        {view === "admin" && <><Row k={t("supplier_gets")} v={o.supplier_total + o.supplier_delivery_fee} /><Row k={t("our_commission")} v={o.commission_total} /></>}
      </div>
    </section>
  );
}

export function PaymentsPanel({ o, payments, t, l, admin }: { o: OrderRow; payments: Payment[]; t: T; l: Locale; admin?: boolean }) {
  const due = ["cancelled", "rejected"].includes(o.status) ? 0 : Math.max(o.total - (o.paid - o.refunded), 0);
  return (
    <section className="panel">
      <h2 className="mb-2">{t("payment")}</h2>
      <p>{t(o.payment_mode === "full" ? "mode_full" : "mode_cod")}</p>
      <ul className="rows mt-1">
        {payments.filter((p) => p.status === "captured").map((p) => (
          <li key={p.id} className="flex justify-between gap-4 py-2.5">
            <span><b>{t(`pay_${p.kind}`)}</b>{p.captured_at && <span className="num block">{dateTime(p.captured_at, l)}</span>}
              {admin && p.rzp_payment_id && <span className="block wrap-anywhere">{p.rzp_payment_id}, {p.method.toUpperCase()}. {t("fee_was", { fee: money(p.gateway_fee) })}</span>}
              {admin && p.collected_by && <span className="block">{t(p.collected_by === "supplier" ? "cash_with_supplier" : "cash_with_us")}</span>}</span>
            <span className="rate">{money(p.amount)}</span>
          </li>
        ))}
        {o.refunded > 0 && <li className="flex justify-between gap-4 py-2.5"><b>{t("refunded")}</b><span className="rate">{money(-o.refunded)}</span></li>}
        <li className="flex justify-between gap-4 py-2.5 text-xl font-bold"><span>{t("still_to_pay")}</span><span className="rate">{money(due)}</span></li>
      </ul>
    </section>
  );
}

export function Delivery({ o, t, l, contact }: { o: OrderRow; t: T; l: Locale; contact?: boolean }) {
  return (
    <section className="panel">
      <h2 className="mb-2">{t("deliver_to")}</h2>
      {o.deliver_on && <p className="mb-3 rounded-md border-2 border-white bg-deep px-3 pt-2 pb-1.5 font-bold">{t("deliver_on", { d: deliverText(o, t, l) })}</p>}
      <p className="text-lg font-bold">{o.contact_name}</p>
      <p className="num"><a className="link" href={`tel:+91${o.contact_phone}`}>+91 {o.contact_phone}</a></p>
      <p className="mt-2 whitespace-pre-line">{o.address}</p>
      {o.landmark && <p>{t("near", { place: o.landmark })}</p>}
      <p>{t("city_line", { pin: o.pincode })}</p>
      {o.note && <p className="mt-2"><b>{t("note")}:</b> {o.note}</p>}
      {contact && <p className="mt-3 flex flex-wrap gap-2"><a className="btn btn-small" href={`tel:+91${o.contact_phone}`}>{t("call")}</a><a className="btn btn-small" target="_blank" rel="noreferrer" href={waLink(o.contact_phone, t("wa_about_order", { no: o.order_no }))}>WhatsApp</a>
        <a className="btn btn-small" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.address}, ${o.landmark}, Raipur ${o.pincode}`)}`}>{t("open_map")}</a></p>}
    </section>
  );
}
