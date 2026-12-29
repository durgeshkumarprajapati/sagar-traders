import { env } from "@/lib/env";
import { rpc } from "@/lib/db";
import { money, todayIST } from "@/lib/format";
import { admins, notify } from "@/lib/notify";
import type { SettlementDue } from "@/lib/types";

/** Once a day (see vercel.json): cancels unpaid orders older than a day and reminds the admin to settle suppliers. */
export async function GET(req: Request) {
  if (!env.cronSecret || req.headers.get("authorization") !== `Bearer ${env.cronSecret}`) return new Response("Not allowed", { status: 401 });
  const cancelled = await rpc<number>("daily_cleanup");
  const due = await rpc<SettlementDue[]>("settlement_due", { p_until: todayIST() });
  if (due.length) await notify(await admins(), "settle_reminder", { count: due.length, total: money(due.reduce((n, d) => n + d.net_amount, 0)) }, "/admin/settlements");
  return Response.json({ cancelled, suppliersToSettle: due.length });
}
