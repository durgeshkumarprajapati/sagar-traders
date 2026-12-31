import type { NextRequest } from "next/server";
import { getProfile } from "@/lib/auth";
import { todayIST } from "@/lib/format";
import { pick, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { addDays, readPeriod } from "@/lib/period";
import { loadSpending, siteName, sumBy } from "@/lib/spending";
import { xlsx, type Cell } from "@/lib/xlsx";

/** The same report as the page, as an Excel file: every line, then totals by site and month, and by material. */
export async function GET(req: NextRequest) {
  const me = await getProfile();
  if (me?.role !== "customer") return new Response("Not allowed", { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams), { t, l } = await getT(), { from, to } = readPeriod(sp, addDays(todayIST(), -364));
  const { orders } = await loadSpending(me.id, from, to, sp.site ?? ""), total = orders.reduce((n, o) => n + o.total, 0);
  const head = (...k: Key[]): Cell[] => k.map((x) => ({ bold: t(x) }));
  const lines: Cell[][] = orders.flatMap((o) => {
    const start: Cell[] = [{ date: o.day }, o.day.slice(0, 7), siteName(o), o.order_no, pick(l, o.supplier_name, o.supplier_name_hi)];
    return [...o.items.map((i): Cell[] => [...start, pick(l, i.name_en, i.name_hi), Number(i.qty), t(`u_${i.unit}` as Key), { money: i.rate }, { money: i.amount }]), ...(o.delivery_fee ? [[...start, t("delivery"), null, null, null, { money: o.delivery_fee }] as Cell[]] : []), ...(o.discount ? [[...start, t(`off_${o.offer_code || "loyal"}` as Key), null, null, null, { money: -o.discount }] as Cell[]] : [])];
  });
  const bySite = sumBy(orders, (o) => `${siteName(o)}|${o.day.slice(0, 7)}`, (o) => o.total).sort((a, b) => a.key.localeCompare(b.key)), byMaterial = sumBy(orders.flatMap((o) => o.items), (i) => `${i.name_en}|${i.unit}`, (i) => i.amount);
  const file = xlsx([
    { name: t("x_items"), widths: [13, 10, 32, 14, 26, 32, 11, 10, 12, 14], rows: [head("date", "x_month", "x_site", "x_order", "supplier", "f_material", "x_qty", "x_unit", "x_rate", "x_amount"), ...lines, [...Array(8).fill(null), { bold: t("total") }, { boldMoney: total }]] },
    { name: t("x_by_site"), widths: [36, 12, 10, 16], rows: [head("x_site", "x_month", "nav_orders", "x_amount"), ...bySite.map((s): Cell[] => [siteName(s.items[0]), s.items[0].day.slice(0, 7), s.items.length, { money: s.value }]), [null, null, { bold: t("total") }, { boldMoney: total }]] },
    { name: t("x_by_material"), widths: [36, 12, 10, 16], rows: [head("f_material", "x_qty", "x_unit", "x_amount"), ...byMaterial.map((m): Cell[] => [pick(l, m.items[0].name_en, m.items[0].name_hi), Math.round(m.items.reduce((n, i) => n + Number(i.qty), 0) * 100) / 100, t(`u_${m.items[0].unit}` as Key), { money: m.value }])] },
  ]);
  return new Response(new Uint8Array(file), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="site-expenses-${to}.xlsx"`, "Cache-Control": "private, no-store" } });
}
