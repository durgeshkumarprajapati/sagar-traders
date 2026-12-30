import Link from "next/link";
import { sendQuote } from "@/app/actions/bulk";
import { ActionForm, Area, Field, Submit } from "@/components/form";
import { AutoRefresh } from "@/components/auto-refresh";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { bulkForSupplier, type AskedRequest } from "@/lib/bulk";
import { dateOnly, fromPaise, lineTotal, money, qtyText } from "@/lib/format";
import { pick, unitFor, type Key, type T } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import type { BulkQuote, Locale } from "@/lib/types";

const What = ({ r, t, l }: { r: AskedRequest; t: T; l: Locale }) => (
  <div><h3>{pick(l, r.name_en, r.name_hi)}</h3><p className="num text-xl font-bold">{qtyText(r.qty)} {unitFor(t, r.unit, r.qty)}</p>
    <p className="num whitespace-normal">{t("city_line", { pin: r.pincode })}{r.needed_by && `. ${t("bulk_needed")}: ${dateOnly(r.needed_by, l)}`}</p>
    {r.note && <p className="mt-1 wrap-anywhere"><b>{t("note")}:</b> {r.note}</p>}</div>
);
const QuoteForm = ({ r, q, t }: { r: AskedRequest; q?: BulkQuote; t: T }) => (
  <ActionForm key={q?.created_at} action={sendQuote.bind(null, r.id)} className="mt-3 space-y-4">
    <div className="grid gap-4 sm:grid-cols-3"><Field name="rate" label={t("f_bulk_rate", { unit: t(`u_${r.unit}` as Key) })} defaultValue={q && fromPaise(q.supplier_rate)} inputMode="decimal" autoComplete="off" /><Field name="delivery" label={t("f_bulk_delivery")} hint={t("bulk_delivery_hint")} defaultValue={q ? fromPaise(q.delivery_fee) : ""} inputMode="decimal" autoComplete="off" /><Field name="days" label={t("f_bulk_days")} hint={t("bulk_days_hint")} defaultValue="3" inputMode="numeric" maxLength={2} autoComplete="off" /></div>
    <Area name="note" label={t("f_note")} hint={t("reason_hint")} defaultValue={q?.note} maxLength={300} />
    <Submit>{t("bulk_send_price")}</Submit>
  </ActionForm>
);

export const generateMetadata = async () => ({ title: (await getT()).t("nav_bulk") });
export default async function SupplierBulk() {
  const me = await requireRole("supplier", "/supplier/bulk"), { t, l } = await getT();
  const { open, quotes, answered, orders } = await bulkForSupplier(me.supplier_id!), fresh = open.filter((r) => !quotes.some((q) => q.request_id === r.id));
  return (
    <Page title={t("nav_bulk")}>
      <AutoRefresh />
      <p className="-mt-3 mb-5 max-w-prose">{t("bulk_supplier_help")}</p>
      <h2 className="mb-3">{t("bulk_new_requests", { n: fresh.length })}</h2>
      {fresh.length ? <ul className="space-y-4">{fresh.map((r) => <li key={r.id} className="panel border-2 border-white"><What r={r} t={t} l={l} /><QuoteForm r={r} t={t} /></li>)}</ul> : <Empty text={t("bulk_supplier_none")} />}
      {quotes.length > 0 && <section className="mt-8"><h2 className="mb-3">{t("bulk_your_prices")}</h2><ul className="rows panel py-0">{quotes.map((q) => {
        const r = answered.find((x) => x.id === q.request_id), won = orders.find((o) => o.bulk_quote_id === q.id);
        if (!r) return null;
        const live = r.status === "open" && !r.order_id, goods = lineTotal(Number(r.qty), q.supplier_rate);
        return <li key={q.id} className="py-4"><div className="grid gap-x-6 gap-y-2 sm:grid-cols-[1fr_auto]"><What r={r} t={t} l={l} />
          <div className="sm:text-right"><span className="rate text-2xl">{money(q.supplier_rate)}</span> {t("per_unit", { unit: t(`u_${r.unit}` as Key) })}<span className="num block whitespace-normal">{t("bulk_you_get", { a: money(goods + q.delivery_fee), d: q.delivery_fee ? money(q.delivery_fee) : t("free") })}</span><span className="num block whitespace-normal">{t("bulk_valid", { d: dateOnly(q.valid_until, l) })}</span></div></div>
          <p className="mt-2"><span className={`tag ${won ? "tag-solid" : "tag-quiet"} whitespace-normal`}>{won ? t("bulk_won", { no: won.order_no }) : !live ? t(r.status === "closed" ? "bulk_closed" : "bulk_lost") : t(`q_${q.status}`)}</span></p>
          {won && <p className="mt-2"><Link className="link font-semibold" href={`/supplier/orders/${won.id}`}>{t("bulk_open_order")}</Link></p>}
          {q.reason && live && <p className="mt-2 wrap-anywhere">{t("reason_is", { r: q.reason })}</p>}
          {live && <details className="mt-2"><summary className="py-1 font-semibold">{t("bulk_change_price")}</summary><p className="mt-1">{t("bulk_change_help")}</p><QuoteForm r={r} q={q} t={t} /></details>}</li>;
      })}</ul></section>}
    </Page>
  );
}
