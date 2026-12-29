import { SettlementTable } from "@/components/settlement-table";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, rpc, run } from "@/lib/db";
import { money, todayIST } from "@/lib/format";
import { getT } from "@/lib/locale";
import type { Settlement, SettlementDue } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_payouts") });
export default async function Payouts() {
  const me = await requireRole("supplier");
  const { t, l } = await getT();
  const [due, past] = await Promise.all([rpc<SettlementDue[]>("settlement_due", { p_until: todayIST() }), run<Settlement[]>(db().from("settlements").select("*").eq("supplier_id", me.supplier_id!).order("created_at", { ascending: false }).limit(100))]);
  const mine = due.find((d) => d.supplier_id === me.supplier_id);
  return (
    <Page title={t("nav_payouts")}>
      <section className="panel mb-8 border-2 border-white"><p>{t(mine && mine.net_amount < 0 ? "you_owe" : "waiting_payout")}</p><p className="rate text-4xl">{money(Math.abs(mine?.net_amount ?? 0))}</p>{mine && <p className="mt-1">{t("payout_math", { n: mine.order_count, goods: money(mine.goods_amount), del: money(mine.delivery_amount), cash: money(mine.cash_with_supplier) })}</p>}</section>
      <h2 className="mb-3">{t("past_payouts")}</h2>
      {past.length ? <SettlementTable rows={past} t={t} l={l} /> : <Empty text={t("no_payouts")} />}
    </Page>
  );
}
