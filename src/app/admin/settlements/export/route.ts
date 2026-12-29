import { getProfile } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { dateTime, todayIST } from "@/lib/format";
import type { Settlement } from "@/lib/types";

const cell = (v: string | number) => {
  const s = String(v);
  return `"${(typeof v === "string" && /^[=+\-@\t]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`; // stops spreadsheet formulas in typed text
};

export async function GET() {
  if ((await getProfile())?.role !== "admin") return new Response("Not allowed", { status: 403 });
  const [rows, sup] = await Promise.all([
    run<Settlement[]>(db().from("settlements").select("*").order("created_at", { ascending: false }).limit(1000)),
    run<{ id: string; name: string }[]>(db().from("suppliers").select("id,name")),
  ]);
  const name = new Map(sup.map((s) => [s.id, s.name]));
  const head = ["Settled at", "Supplier", "Orders up to", "Orders", "Material amount", "Delivery amount", "Cash already with supplier", "Net paid", "Method", "Reference", "Note"];
  const body = rows.map((r) => [dateTime(r.created_at), name.get(r.supplier_id) ?? "", r.settled_until, r.order_count, r.goods_amount / 100, r.delivery_amount / 100, r.cash_with_supplier / 100, r.net_amount / 100, r.method, r.reference, r.note]);
  return new Response("\ufeff" + [head, ...body].map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="settlements-${todayIST()}.csv"` },
  });
}
