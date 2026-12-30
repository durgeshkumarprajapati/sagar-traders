import { Empty, OrderRows, Page } from "@/components/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { OrderAgain } from "@/components/order-again";
import { RatePrompt } from "@/components/rate-prompt";
import { PushToggle } from "@/components/pwa";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { env } from "@/lib/env";
import { getT } from "@/lib/locale";
import type { OrderRow } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_my_orders") });
export default async function Orders() {
  const me = await requireRole("customer", "/orders");
  const { t, l } = await getT();
  const orders = await run<OrderRow[]>(db().from("order_list").select("*").eq("customer_id", me.id).order("created_at", { ascending: false }).limit(100));
  return <Page title={t("nav_my_orders")}><AutoRefresh /><RatePrompt customerId={me.id} t={t} l={l} />{orders.length ? <><PushToggle publicKey={env.vapid.publicKey} compact /><OrderRows orders={orders} base="/orders" t={t} l={l} show="supplier" action={(o) => o.status === "delivered" && <div className="-mt-1 pb-4"><OrderAgain id={o.id} className="btn btn-small" /></div>} /></> : <Empty text={t("no_orders")} href="/search" cta={t("find_materials")} />}</Page>;
}
