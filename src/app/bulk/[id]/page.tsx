import Link from "next/link";
import { notFound } from "next/navigation";
import { closeBulk } from "@/app/actions/bulk";
import { ActionButton } from "@/components/form";
import { AutoRefresh } from "@/components/auto-refresh";
import { Notice, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { dateOnly, lineTotal, money, qtyText, todayIST } from "@/lib/format";
import { pick, unitFor, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import type { BulkQuote, BulkRequest } from "@/lib/types";
import { bulkState } from "../state";

export const generateMetadata = async () => ({ title: (await getT()).t("bulk_title") });
export default async function BulkOne({ params }: PageProps<"/bulk/[id]">) {
  const { id } = await params, me = await requireRole("customer", `/bulk/${id}`), { t, l } = await getT();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const r = await run<BulkRequest | null>(db().from("bulk_request_list").select("*").eq("id", id).eq("customer_id", me.id).maybeSingle());
  if (!r) notFound();
  const [quotes, listed] = await Promise.all([
    run<BulkQuote[]>(db().from("bulk_quotes").select("*").eq("request_id", id).eq("status", "shared")),
    run<{ sell_price: number }[]>(db().from("public_offers").select("sell_price").eq("material_id", r.material_id).eq("in_stock", true).order("sell_price").limit(1))]);
  const sup = quotes.length ? await run<{ id: string; name: string; name_hi: string; paused_at: string | null; is_active: boolean }[]>(db().from("suppliers").select("id,name,name_hi,paused_at,is_active").in("id", quotes.map((q) => q.supplier_id))) : [];
  const total = (q: BulkQuote) => lineTotal(Number(r.qty), q.supplier_rate + (q.commission ?? 0)) + q.delivery_fee;
  const unit = t(`u_${r.unit}` as Key), open = r.status === "open" && !r.order_id, best = Math.min(...quotes.filter((q) => q.valid_until >= todayIST()).map(total));
  return (
    <Page title={pick(l, r.name_en, r.name_hi)} side={<span className={`tag ${r.quotes_shared && open ? "tag-solid" : "tag-quiet"}`}>{bulkState(r, t)}</span>}>
      <AutoRefresh />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="space-y-4">
          {r.order_id && <section className="panel border-2 border-white"><h2 className="mb-3">{t("bulk_ordered_text", { no: r.order_no ?? "" })}</h2><Link className="btn btn-main" href={`/orders/${r.order_id}`}>{t("bulk_open_order")}</Link></section>}
          {!quotes.length && <Notice>{t(open ? "bulk_wait_text" : "bulk_no_price")}</Notice>}
          {listed[0] && quotes.length > 0 && <p className="text-lg">{t("bulk_listed", { a: money(listed[0].sell_price), unit })}</p>}
          <ul className="space-y-3">{[...quotes].sort((a, b) => total(a) - total(b)).map((q) => {
            const s = sup.find((x) => x.id === q.supplier_id), rate = q.supplier_rate + (q.commission ?? 0), old = q.valid_until < todayIST(), low = quotes.length > 1 && total(q) === best && !old;
            return (
              <li key={q.id} className={`panel grid gap-x-6 gap-y-3 border-2 md:grid-cols-[1fr_auto] md:items-center ${low ? "border-white" : "border-transparent"}`}>
                <div><h2 className="flex flex-wrap items-center gap-2">{s && pick(l, s.name, s.name_hi)}{low && <span className="tag [font-stretch:100%]">{t("lowest")}</span>}</h2>
                  <p><span className="rate text-4xl leading-none">{money(rate)}</span> {t("per_unit", { unit })}</p>
                  <dl className="mt-2 grid max-w-xs grid-cols-[1fr_auto] gap-x-4"><dt>{t("material_total")}</dt><dd className="rate text-right">{money(total(q) - q.delivery_fee)}</dd><dt>{t("delivery")}</dt><dd className="rate text-right">{q.delivery_fee ? money(q.delivery_fee) : t("free")}</dd><dt className="font-bold">{t("total")}</dt><dd className="rate text-right font-bold">{money(total(q))}</dd></dl>
                  {q.note && <p className="mt-2 wrap-anywhere">{q.note}</p>}
                  <p className="num mt-2 whitespace-normal">{t(old ? "bulk_expired" : "bulk_valid", { d: dateOnly(q.valid_until, l) })}</p></div>
                {open && !old && (s?.is_active && !s.paused_at ? <Link className="btn btn-main" href={`/bulk/order/${q.id}`}>{t("bulk_accept")}</Link> : <b>{t("closed_now")}</b>)}
              </li>);
          })}</ul>
        </div>
        <aside className="panel"><h2>{t("bulk_request")}</h2>
          <dl className="rows mt-1"><div className="flex justify-between gap-4 py-2"><dt>{t("f_bulk_qty")}</dt><dd className="num font-bold">{qtyText(r.qty)} {unitFor(t, r.unit, r.qty)}</dd></div><div className="flex justify-between gap-4 py-2"><dt>{t("f_pincode")}</dt><dd className="num font-bold">{r.pincode}</dd></div>{r.needed_by && <div className="flex justify-between gap-4 py-2"><dt>{t("bulk_needed")}</dt><dd className="num font-bold">{dateOnly(r.needed_by, l)}</dd></div>}</dl>
          {r.note && <p className="mt-2 wrap-anywhere"><b>{t("note")}:</b> {r.note}</p>}
          {open && <div className="mt-4"><ActionButton className="btn w-full" action={closeBulk.bind(null, r.id)} confirm={t("bulk_close_confirm")}>{t("bulk_close")}</ActionButton></div>}
          <p className="mt-4"><Link className="link" href="/bulk">{t("bulk_all")}</Link></p></aside>
      </div>
    </Page>
  );
}
