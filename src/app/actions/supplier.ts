"use server";
import { z } from "zod";
import { assertRole } from "@/lib/auth";
import { AppError, db, run } from "@/lib/db";
import { safe } from "@/lib/action";
import { getT } from "@/lib/locale";
import type { ActionResult } from "@/lib/types";

/** Stops or restarts new orders for a supplier. Orders already placed carry on. The admin can do it for any supplier. */
export async function setClosed(supplierId: string | null, closed: boolean): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("supplier", "admin"), id = me.role === "admin" ? z.uuid().parse(supplierId) : me.supplier_id!;
    await run(db().from("suppliers").update({ paused_at: closed ? new Date().toISOString() : null }).eq("id", id));
    return { ok: true, message: (await getT()).t(closed ? "closed_done" : "opened_done") };
  });
}

/** Supplier: marks one of their own live materials as in or out of stock. No approval needed. */
export async function setStock(offerId: string, inStock: boolean): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("supplier");
    const done = await run<{ id: string }[]>(db().from("offers").update({ in_stock: inStock === true }).eq("id", z.uuid().parse(offerId)).eq("supplier_id", me.supplier_id!).eq("is_active", true).select("id"));
    if (!done.length) throw new AppError("NOT_ALLOWED");
    return { ok: true, message: (await getT()).t(inStock ? "stock_on_done" : "stock_off_done") };
  });
}
