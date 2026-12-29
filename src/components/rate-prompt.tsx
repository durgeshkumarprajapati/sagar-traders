import Link from "next/link";
import { db, run } from "@/lib/db";
import { pick, type T } from "@/lib/i18n";
import type { Locale, OrderRow } from "@/lib/types";

/** Asks for a rating on the client's latest delivery that has none yet. */
export async function RatePrompt({ customerId, t, l }: { customerId: string; t: T; l: Locale }) {
  const o = await run<Pick<OrderRow, "id" | "order_no" | "supplier_name" | "supplier_name_hi"> | null>(
    db().from("order_list").select("id,order_no,supplier_name,supplier_name_hi").eq("customer_id", customerId).eq("status", "delivered").eq("reviewed", false).order("delivered_at", { ascending: false }).limit(1).maybeSingle());
  if (!o) return null;
  return (
    <section className="panel mb-6 flex flex-wrap items-center justify-between gap-3 border-2 border-white">
      <div><h2>{t("rate_title", { name: pick(l, o.supplier_name, o.supplier_name_hi) })}</h2><p>{t("rate_prompt", { no: o.order_no })}</p></div>
      <Link href={`/orders/${o.id}`} className="btn btn-main">{t("rate_now")}</Link>
    </section>
  );
}
