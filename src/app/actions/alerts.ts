"use server";
import { z } from "zod";
import { assertRole } from "@/lib/auth";
import { AppError, db, run } from "@/lib/db";
import { safe } from "@/lib/action";
import { getT } from "@/lib/locale";
import type { ActionResult } from "@/lib/types";

/** Client: follows a material, or stops. They hear about it when the lowest rate goes down. */
export async function followRate(materialId: string, on: boolean): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("customer"), material_id = z.uuid().parse(materialId), { t } = await getT();
    if (!on) {
      await run(db().from("price_alerts").delete().eq("customer_id", me.id).eq("material_id", material_id));
      return { ok: true, message: t("follow_off_done") };
    }
    if ((await run<unknown[]>(db().from("price_alerts").select("material_id").eq("customer_id", me.id))).length >= 100) throw new AppError("TOO_MANY_ALERTS");
    const low = await run<{ sell_price: number }[]>(db().from("public_offers").select("sell_price").eq("material_id", material_id).eq("in_stock", true).order("sell_price").limit(1));
    await run(db().from("price_alerts").upsert({ customer_id: me.id, material_id, last_price: low[0]?.sell_price ?? null }));
    return { ok: true, message: t("follow_on_done") };
  });
}
