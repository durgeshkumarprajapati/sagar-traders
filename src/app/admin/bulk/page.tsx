import Link from "next/link";
import { closeBulk, declineQuote, shareQuote } from "@/app/actions/bulk";
import { Results } from "@/components/instant";
import { Bones } from "@/components/skeleton";
import { ActionButton, ActionForm, Field, Submit } from "@/components/form";
import { AutoRefresh } from "@/components/auto-refresh";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { dateOnly, dateTime, fromPaise, lineTotal, money, qtyText, todayIST, waLink } from "@/lib/format";
import { pick, unitFor, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import type { BulkQuote, BulkRequest, PublicOffer } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_bulk") });
export default async function AdminBulk({ searchParams }: PageProps<"/admin/bulk">) {
  await requireRole("admin", "/admin/bulk");
  const { t, l } = await getT(), done = (await searchParams).s === "done", base = db().from("bulk_request_list").select("*").order("created_at", { ascending: false }).limit(60);
  const list = await run<BulkRequest[]>(done ? base.or("status.eq.closed,order_no.not.is.null") : base.eq("status", "open").is("order_id", null));
  const [quotes, sup, listed] = await Promise.all([
    list.length ? run<BulkQuote[]>(db().from("bulk_quotes").select("*").in("request_id", list.map((r) => r.id)).order("supplier_rate")) : [],
    run<{ id: string; name: string; name_hi: string; phone: string }[]>(db().from("suppliers").select("id,name,name_hi,phone")),
    list.length ? run<Pick<PublicOffer, "material_id" | "sell_price">[]>(db().from("public_offers").select("material_id,sell_price").in("material_id", [...new Set(list.map((r) => r.material_id))]).eq("in_stock", true).order("sell_price")) : []]);
  return (
    <Page title={t("nav_bulk")}>
      <AutoRefresh />
      <p className="-mt-3 mb-4 max-w-prose">{t("bulk_admin_help")}</p>
      <nav className="mb-6 flex flex-wrap gap-2" aria-label={t("nav_bulk")}>{([["/admin/bulk", "bulk_tab_open", !done], ["/admin/bulk?s=done", "bulk_tab_done", done]] as const).map(([h, k, on]) => <Link key={h} href={h} aria-current={on ? "true" : undefined} className="btn btn-small aria-[current]:border-white aria-[current]:bg-deep">{t(k)}</Link>)}</nav>
      <Results wait={<Bones kind="rows" />}>
      {!list.length && <Empty text={t(done ? "bulk_admin_none_done" : "bulk_admin_none")} />}
      <ul className="space-y-5">{list.map((r) => {
        const own = quotes.filter((q) => q.request_id === r.id), unit = t(`u_${r.unit}` as Key), low = listed.find((x) => x.material_id === r.material_id), live = r.status === "open" && !r.order_id;
        return (
          <li key={r.id} className={`panel ${live && own.some((q) => q.status === "sent") ? "border-2 border-white" : ""}`}>
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
              <div><h2>{pick(l, r.name_en, r.name_hi)}</h2><p className="num text-xl font-bold">{qtyText(r.qty)} {unitFor(t, r.unit, r.qty)}</p>
                <p className="num whitespace-normal">{t("city_line", { pin: r.pincode })}{r.needed_by && `. ${t("bulk_needed")}: ${dateOnly(r.needed_by, l)}`}</p><p className="num whitespace-normal">{dateTime(r.created_at, l)}</p>{r.note && <p className="mt-1 max-w-prose wrap-anywhere"><b>{t("note")}:</b> {r.note}</p>}
                {low && <p>{t("bulk_listed", { a: money(low.sell_price), unit })}</p>}</div>
              <div><p className="text-lg font-bold">{r.customer_name}</p><p className="num mb-2">+91 {r.customer_phone}</p><div className="flex flex-wrap gap-2"><a className="btn btn-small" href={`tel:+91${r.customer_phone}`} aria-label={t("call_name", { name: r.customer_name })}>{t("call")}</a><a className="btn btn-small" target="_blank" rel="noreferrer" href={waLink(r.customer_phone, "")} aria-label={t("wa_name", { name: r.customer_name })}>WhatsApp</a></div></div>
            </div>
            {r.order_id && <p className="mt-3"><Link className="link font-semibold" href={`/admin/orders/${r.order_id}`}>{t("bulk_ordered_text", { no: r.order_no ?? "" })}</Link></p>}
            {r.status === "closed" && <p className="mt-3 font-semibold">{t("bulk_closed")}</p>}
            {!own.length && live && <p className="mt-3 border-t border-line pt-3">{t("bulk_no_quotes")}</p>}
            {own.length > 0 && <ul className="rows mt-3 border-t border-line">{own.map((q) => {
              const s = sup.find((x) => x.id === q.supplier_id), old = q.valid_until < todayIST(), goods = lineTotal(Number(r.qty), q.supplier_rate), extra = lineTotal(Number(r.qty), q.commission ?? 0);
              return (
                <li key={q.id} className="py-4"><div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1"><div><b className="text-lg">{s && pick(l, s.name, s.name_hi)}</b> <span className={`tag ml-1 ${q.status === "sent" ? "tag-solid" : "tag-quiet"}`}>{t(`qa_${q.status}`)}</span><p className="num whitespace-normal">{t(old ? "bulk_expired" : "bulk_valid", { d: dateOnly(q.valid_until, l) })}</p>{q.note && <p className="wrap-anywhere">{q.note}</p>}{q.reason && <p className="wrap-anywhere">{t("reason_is", { r: q.reason })}</p>}</div>
                  <div className="sm:text-right"><span className="rate text-2xl">{money(q.supplier_rate)}</span> {t("per_unit", { unit })}<span className="num block whitespace-normal">{t("bulk_you_get_admin", { a: money(goods + q.delivery_fee), d: q.delivery_fee ? money(q.delivery_fee) : t("free") })}</span>
                    {q.status === "shared" && <span className="num block whitespace-normal font-semibold">{t("bulk_client_pays", { a: money(goods + extra + q.delivery_fee), c: money(extra) })}</span>}</div></div>
                  {live && !old && <div className="mt-3 grid gap-3 lg:grid-cols-2 lg:items-start"><ActionForm key={`${q.created_at}${q.commission}`} action={shareQuote.bind(null, q.id)} className="space-y-3"><Field name="commission" label={t("f_bulk_commission", { unit })} hint={t("bulk_commission_hint")} defaultValue={q.commission === null ? "" : fromPaise(q.commission)} inputMode="decimal" autoComplete="off" /><Submit>{t(q.status === "shared" ? "bulk_change_share" : "bulk_share")}</Submit></ActionForm>
                    {q.status !== "declined" && <details><summary className="py-1 font-semibold">{t("bulk_decline")}</summary><ActionForm action={declineQuote.bind(null, q.id)} className="mt-2 space-y-3"><Field name="reason" label={t("f_reason")} hint={t("bulk_reason_hint")} maxLength={300} autoComplete="off" /><Submit className="btn">{t("bulk_decline")}</Submit></ActionForm></details>}</div>}</li>);
            })}</ul>}
            {live && <div className="mt-3 border-t border-line pt-3"><ActionButton className="btn btn-small" action={closeBulk.bind(null, r.id)} confirm={t("bulk_close_confirm")}>{t("bulk_close")}</ActionButton></div>}
          </li>);
      })}</ul>
      </Results>
    </Page>
  );
}
