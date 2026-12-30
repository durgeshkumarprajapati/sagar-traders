import { settle } from "@/app/actions/admin";
import { Results } from "@/components/instant";
import { Bones } from "@/components/skeleton";
import { ActionForm, Field, Select, Submit } from "@/components/form";
import { SettlementTable } from "@/components/settlement-table";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, rpc, run } from "@/lib/db";
import { money, todayIST } from "@/lib/format";
import type { Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import type { Settlement, SettlementDue } from "@/lib/types";

const Row = ({ k, v }: { k: string; v: number }) => <div className="flex justify-between gap-6 py-1"><dt>{k}</dt><dd className="rate">{money(v)}</dd></div>;
export const generateMetadata = async () => ({ title: (await getT()).t("nav_settle") });
export default async function Settlements({ searchParams }: PageProps<"/admin/settlements">) {
  await requireRole("admin", "/admin/settlements");
  const { t, l } = await getT(), sp = await searchParams, today = todayIST();
  const until = /^\d{4}-\d{2}-\d{2}$/.test(String(sp.until)) && !Number.isNaN(Date.parse(String(sp.until))) && String(sp.until) <= today ? String(sp.until) : today;
  const [due, past, sup] = await Promise.all([rpc<SettlementDue[]>("settlement_due", { p_until: until }), run<Settlement[]>(db().from("settlements").select("*").order("created_at", { ascending: false }).limit(60)), run<{ id: string; name: string }[]>(db().from("suppliers").select("id,name"))]);
  return (
    <Page title={t("nav_settle")} side={<form className="flex items-end gap-2"><label className="font-semibold">{t("delivered_until")}<input className="input" type="date" name="until" defaultValue={until} max={today} /></label><button type="submit" className="btn">{t("show")}</button></form>}>
      <p className="-mt-3 mb-5 max-w-prose">{t("settle_text")}</p>
      <Results wait={<Bones kind="rows" />}>
      {!due.length && <Empty text={t("settle_none")} />}
      <ul className="space-y-4">
        {due.map((d) => {
          return (
            <li key={d.supplier_id} className="panel grid gap-6 md:grid-cols-2">
              <div><h2>{d.supplier_name}</h2><p className="num whitespace-normal">{t("orders_list", { n: d.order_count, list: d.order_nos })}</p>
                <dl className="mt-2"><Row k={t("material_at_rate")} v={d.goods_amount} /><Row k={t("delivery")} v={d.delivery_amount} /><Row k={t("less_cash")} v={-d.cash_with_supplier} /></dl>
                <div className="mt-1 flex items-baseline justify-between gap-4 border-t-2 border-white pt-2"><b>{t(d.net_amount < 0 ? "collect_from" : "pay_to")}</b><span className="rate text-3xl">{money(Math.abs(d.net_amount))}</span></div>
                <p className="mt-1">{t("commission_kept", { a: money(d.commission) })}</p></div>
              <div className="space-y-4">
                <p>{d.upi_id || d.bank_account ? <>{d.upi_id && <>UPI: <b className="wrap-anywhere">{d.upi_id}</b><br /></>}{d.bank_account && <>{d.bank_name} <b className="num">{d.bank_account}</b>, IFSC <b>{d.bank_ifsc}</b></>}</> : t("no_bank")}</p>
                <ActionForm action={settle.bind(null, d.supplier_id, until, d.net_amount)}>
                  <div className="grid gap-4 sm:grid-cols-2"><Select name="method" label={t("f_method")} defaultValue={d.net_amount === 0 ? "adjusted" : "upi"}>{["upi", "imps", "neft", "rtgs", "cash", "cheque", "adjusted"].map((m) => <option key={m} value={m}>{t(`m_${m}` as Key)}</option>)}</Select><Field name="reference" label={t("f_reference")} autoComplete="off" /></div>
                  <Field name="note" label={t("f_note")} /><p>{t("settle_warning")}</p><Submit>{t("mark_settled")}</Submit>
                </ActionForm></div>
            </li>
          );
        })}
      </ul>
      <div className="mt-10 mb-3 flex flex-wrap items-center justify-between gap-3"><h2>{t("past_settlements")}</h2>{past.length > 0 && <a className="btn btn-small" href="/admin/settlements/export" download>{t("download_csv")}</a>}</div>
      {past.length ? <SettlementTable rows={past} names={new Map(sup.map((s) => [s.id, s.name]))} t={t} l={l} /> : <Empty text={t("no_settlements")} />}
      </Results>
    </Page>
  );
}
