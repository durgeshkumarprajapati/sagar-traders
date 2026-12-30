import Link from "next/link";
import { Results } from "@/components/instant";
import { Bones } from "@/components/skeleton";
import { AutoRefresh } from "@/components/auto-refresh";
import { Empty, OrderRows, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { pick, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import type { OrderRow } from "@/lib/types";

const TABS = ["all", "placed", "accepted", "dispatched", "delivered", "refund", "rejected", "cancelled", "pending_payment"];
const SIZE = 50;
export const generateMetadata = async () => ({ title: (await getT()).t("nav_orders") });

export default async function AdminOrders({ searchParams }: PageProps<"/admin/orders">) {
  const [, { t, l }, sp] = await Promise.all([requireRole("admin"), getT(), searchParams]);
  const s = TABS.includes(String(sp.s)) ? String(sp.s) : "all", q = String(sp.q ?? "").trim().slice(0, 40), page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const sup = /^[0-9a-f-]{36}$/.test(String(sp.sup)) ? String(sp.sup) : "";
  let query = db().from("order_list").select("*").order("created_at", { ascending: false }).range((page - 1) * SIZE, page * SIZE);
  if (s === "refund") query = query.gt("refund_due", 0); else if (s !== "all") query = query.eq("status", s);
  if (sup) query = query.eq("supplier_id", sup);
  const word = q.replace(/[^\p{L}\p{M}\p{N} ]/gu, "");
  if (word) query = query.or(["order_no", "contact_phone", "contact_name", "supplier_name"].map((c) => `${c}.ilike.*${word}*`).join(","));
  const [suppliers, rows] = await Promise.all([run<{ id: string; name: string; name_hi: string }[]>(db().from("suppliers").select("id,name,name_hi").order("name")), run<OrderRow[]>(query)]), more = rows.length > SIZE;
  const href = (o: Record<string, string | number>) => `/admin/orders?${new URLSearchParams(Object.entries({ s, q, sup, ...o }).filter(([, v]) => v).map(([k, v]) => [k, String(v)]))}`;
  return (
    <Page title={t("nav_orders")}>
      <AutoRefresh />
      <form key={`${s}${q}${sup}`} className="mb-4 flex flex-wrap gap-2"><input type="hidden" name="s" value={s} /><input className="input min-w-0 flex-1 basis-56" type="search" name="q" defaultValue={q} aria-label={t("find_order")} placeholder={t("find_order")} /><select className="input w-auto max-w-full" name="sup" defaultValue={sup} aria-label={t("supplier")}><option value="">{t("all_suppliers")}</option>{suppliers.map((x) => <option key={x.id} value={x.id}>{pick(l, x.name, x.name_hi)}</option>)}</select><button type="submit" className="btn btn-main">{t("search")}</button></form>
      <nav className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1" aria-label={t("nav_orders")}>{TABS.map((x) => <Link key={x} href={href({ s: x })} aria-current={x === s ? "true" : undefined} className="btn btn-small whitespace-nowrap aria-[current]:border-white aria-[current]:bg-deep">{t(x === "all" ? "all" : x === "refund" ? "refund_due_tag" : (`st_${x}` as Key))}</Link>)}</nav>
      <Results wait={<Bones kind="rows" />}>
      {rows.length ? <OrderRows orders={rows.slice(0, SIZE)} base="/admin/orders" t={t} l={l} show="both" /> : <Empty text={t("no_orders_here")} />}
      <div className="mt-4 flex gap-2">{page > 1 && <Link className="btn" href={href({ page: page - 1 })}>{t("newer")}</Link>}{more && <Link className="btn" href={href({ page: page + 1 })}>{t("older")}</Link>}</div>
      </Results>
    </Page>
  );
}
