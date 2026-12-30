"use server";
import { after } from "next/server";
import { z } from "zod";
import { assertRole } from "@/lib/auth";
import { db, rpc, run } from "@/lib/db";
import { f, limit, parse, safe } from "@/lib/action";
import { UNITS } from "@/lib/format";
import { getT } from "@/lib/locale";
import { notifyRateDrop, notifyRequest } from "@/lib/notify";
import { dropPhotos, productPhoto } from "@/lib/photo";
import type { ActionResult } from "@/lib/types";

const id = (v: string) => z.uuid().parse(v);
const sentPhoto = async (r: string) => (await run<{ image_url: string } | null>(db().from("offer_requests").select("image_url").eq("id", id(r)).maybeSingle()))?.image_url;
const unit = z.enum(UNITS as [string, ...string[]], "v_choose");

/** Supplier: add a product, or send a new rate for one already live. It waits for the admin. */
export async function sendRequest(materialId: string | null, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("supplier");
    await limit("offer", 60, 3600, me.id);
    const base = z.object({ supplier_rate: f.rupees(1), min_qty: f.qty, note: f.optional(300) });
    let details: Record<string, unknown>;
    if (materialId) details = { ...parse(base, fd), material_id: id(materialId) };
    else if (fd.get("source") === "new") {
      details = parse(z.object({ name_en: f.text(120, 2), name_hi: f.optional(120), category_id: f.id, unit, brand: f.optional(60), ...base.shape }), fd);
    } else details = parse(z.object({ material_id: f.id, ...base.shape }), fd);
    const image_url = await productPhoto(fd);
    let request: string;
    try { request = await rpc<string>("submit_offer_request", { p_user: me.id, p: { ...details, image_url } }); }
    catch (e) { after(() => dropPhotos(image_url)); throw e; }
    after(() => notifyRequest(request, "offer_request"));
    return { ok: true, message: (await getT()).t("request_sent"), redirect: materialId ? undefined : "/supplier/rates" };
  });
}

export async function withdrawRequest(requestId: string): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("supplier");
    const photo = await sentPhoto(requestId);
    await rpc("withdraw_offer_request", { p_user: me.id, p_request: id(requestId) });
    after(() => dropPhotos(photo));
    return { ok: true, message: (await getT()).t("request_withdrawn") };
  });
}

/** Admin: puts the product live with a commission. New products also need their final details. */
export async function approveRequest(requestId: string, isNew: boolean, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("admin");
    const money = { commission: f.rupees(), use_photo: f.check };
    const { commission, ...details } = !isNew ? parse(z.object(money), fd)
      : fd.get("match") === "existing" ? parse(z.object({ use_material_id: f.id, ...money }), fd) : parse(z.object({
        name_en: f.text(120, 2), name_hi: f.optional(120), brand: f.optional(60), category_id: f.id, hsn: f.optional(10), keywords: f.optional(300),
        gst_rate: z.preprocess((x) => (/^\d{1,2}(\.\d{1,2})?$/.test(String(x).trim()) ? Number(x) : NaN), z.number("v_number").max(40, "v_number_range")), ...money,
      }), fd);
    const r = await run<{ material_id: string | null; image_url: string } | null>(db().from("offer_requests").select("material_id,image_url").eq("id", id(requestId)).maybeSingle());
    const material = r?.material_id ?? ("use_material_id" in details ? details.use_material_id : null);
    const before = material ? (await run<{ image_url: string } | null>(db().from("materials").select("image_url").eq("id", material).maybeSingle()))?.image_url : "";
    const image_url = await productPhoto(fd);
    try { await rpc("approve_offer_request", { p_admin: me.id, p_request: requestId, p_commission: commission, p: { ...details, image_url } }); }
    catch (e) { after(() => dropPhotos(image_url)); throw e; }
    after(async () => { await notifyRequest(requestId, "offer_approved"); await notifyRateDrop(material as string | null); await dropPhotos(before, r?.image_url); }); // whichever photo is not in use now
    return { ok: true, message: (await getT()).t("request_approved") };
  });
}

export async function rejectRequest(requestId: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("admin");
    const { reason } = parse(z.object({ reason: f.text(300, 3) }), fd);
    const photo = await sentPhoto(requestId);
    await rpc("reject_offer_request", { p_admin: me.id, p_request: id(requestId), p_reason: reason });
    after(async () => { await notifyRequest(requestId, "offer_rejected"); await dropPhotos(photo); });
    return { ok: true, message: (await getT()).t("request_rejected") };
  });
}
