"use server";
import { z } from "zod";
import { assertRole } from "@/lib/auth";
import { AppError, db, run } from "@/lib/db";
import { f, parse, safe } from "@/lib/action";
import { getT } from "@/lib/locale";
import type { ActionResult } from "@/lib/types";

const MAX = 20;

/** Client: adds a delivery site ("new") or changes one of their own. */
export async function saveSite(id: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("customer");
    const v = parse(z.object({ label: f.optional(40), contact_name: f.text(80, 2), contact_phone: f.phone, address: f.text(300, 8), landmark: f.optional(120), pincode: f.pincode }), fd);
    const row = { ...v, label: v.label || v.address.slice(0, 40).trim() };
    if (id === "new") {
      const have = await run<{ id: string; address: string; pincode: string }[]>(db().from("client_sites").select("id,address,pincode").eq("customer_id", me.id));
      if (have.length >= MAX) throw new AppError("TOO_MANY_SITES");
      const same = have.find((x) => x.address === v.address && x.pincode === v.pincode);
      if (same) await run(db().from("client_sites").update(row).eq("id", same.id).eq("customer_id", me.id));
      else await run(db().from("client_sites").insert({ ...row, customer_id: me.id }));
    } else await run(db().from("client_sites").update(row).eq("id", z.uuid().parse(id)).eq("customer_id", me.id));
    return { ok: true, message: (await getT()).t("saved") };
  });
}

export async function deleteSite(id: string): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("customer");
    await run(db().from("client_sites").delete().eq("id", z.uuid().parse(id)).eq("customer_id", me.id));
    return { ok: true, message: (await getT()).t("site_deleted") };
  });
}
