"use server";
import { updateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { assertRole, loginEmail } from "@/lib/auth";
import { AppError, db, rpc, run } from "@/lib/db";
import { f, parse, safe } from "@/lib/action";
import { getT } from "@/lib/locale";
import { dropPhotos, productPhoto } from "@/lib/photo";
import { UNITS, money } from "@/lib/format";
import { SHOP } from "@/lib/settings";
import { notify, notifyNewOrder, notifyOrder, notifyRateDrop, notifyTakenBack, supplierUsers } from "@/lib/notify";
import type { ActionResult, Profile } from "@/lib/types";

const saved = async (redirect?: string): Promise<ActionResult> => ({ ok: true, message: (await getT()).t("saved"), redirect });
const idOrNew = z.union([z.literal("new"), z.uuid()]);

export async function saveSupplier(id: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("admin"); idOrNew.parse(id);
    const v = parse(z.object({
      name: f.text(120, 2), name_hi: f.optional(120), contact_name: f.optional(80), phone: f.phone, address: f.optional(300), gstin: f.gstin,
      upi_id: f.optional(80), bank_name: f.optional(80), bank_account: f.optional(30), bank_ifsc: f.optional(11),
      delivery_fee: f.rupees(), urgent_fee: f.rupees(), normal_hours: f.int(1, 720), urgent_hours: f.int(1, 720), offers_urgent: f.check, is_active: f.check,
    }), fd);
    if (id === "new") {
      const row = await run<{ id: string }>(db().from("suppliers").insert(v).select("id").single());
      return saved(`/admin/suppliers/${row.id}`);
    }
    await run(db().from("suppliers").update(v).eq("id", id));
    return saved();
  });
}

/** Creates the supplier's sign-in, or sets a new password on the existing one. */
export async function saveSupplierLogin(supplierId: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("admin"); z.uuid().parse(supplierId);
    const v = parse(z.object({ full_name: f.text(80, 2), login_phone: f.phone, password: f.password }), fd);
    const existing = await run<Profile | null>(db().from("profiles").select("*").eq("phone", v.login_phone).maybeSingle());
    if (existing) {
      if (existing.supplier_id !== supplierId) throw new AppError("PHONE_TAKEN");
      const { error } = await db().auth.admin.updateUserById(existing.id, { password: v.password });
      if (error) throw error;
      await run(db().from("profiles").update({ full_name: v.full_name, is_active: true }).eq("id", existing.id));
      return saved();
    }
    const { data, error } = await db().auth.admin.createUser({ email: loginEmail(v.login_phone), password: v.password, email_confirm: true });
    if (error) { if (error.status === 422) throw new AppError("PHONE_TAKEN"); throw error; }
    try {
      await run(db().from("profiles").insert({ id: data.user.id, role: "supplier", supplier_id: supplierId, full_name: v.full_name, phone: v.login_phone, phone_verified: true }));
    } catch (e) { await db().auth.admin.deleteUser(data.user.id); throw e; }
    return saved();
  });
}

export async function saveOffer(supplierId: string, offerId: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("admin"); z.uuid().parse(supplierId); idOrNew.parse(offerId);
    const v = parse(z.object({ supplier_rate: f.rupees(1), commission: f.rupees(), min_qty: f.qty, in_stock: f.check, is_active: f.check }), fd);
    if (offerId === "new") {
      const { material_id } = parse(z.object({ material_id: f.id }), fd);
      try { await run(db().from("offers").insert({ ...v, supplier_id: supplierId, material_id })); }
      catch (e) { throw e instanceof AppError && e.code === "DUPLICATE" ? new AppError("OFFER_EXISTS") : e; }
    } else await run(db().from("offers").update(v).eq("id", offerId).eq("supplier_id", supplierId));
    after(async () => notifyRateDrop(offerId === "new" ? String(fd.get("material_id")) : (await run<{ material_id: string } | null>(db().from("offers").select("material_id").eq("id", offerId).maybeSingle()))?.material_id));
    return saved();
  });
}

export async function saveMaterial(id: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("admin"); idOrNew.parse(id);
    const v = parse(z.object({
      category_id: f.id, name_en: f.text(120, 2), name_hi: f.optional(120), brand: f.optional(60), unit: z.enum(UNITS as [string, ...string[]], "v_choose"),
      keywords: f.optional(300), description_en: f.optional(1000), description_hi: f.optional(1000), hsn: f.optional(10),
      gst_rate: z.preprocess((x) => (/^\d{1,2}(\.\d{1,2})?$/.test(String(x).trim()) ? Number(x) : NaN), z.number("v_number").max(40, "v_number_range")), is_active: f.check,
    }), fd);
    const patch: typeof v & { image_url?: string } = { ...v };
    const photo = await productPhoto(fd);
    if (photo || fd.get("remove_photo") === "on") patch.image_url = photo;
    const old = id !== "new" && patch.image_url !== undefined ? (await run<{ image_url: string } | null>(db().from("materials").select("image_url").eq("id", id).maybeSingle()))?.image_url : "";
    try {
      if (id === "new") await run(db().from("materials").insert(patch));
      else await run(db().from("materials").update(patch).eq("id", id));
    } catch (e) { after(() => dropPhotos(photo)); throw e; }
    if (old) after(() => dropPhotos(old));
    return saved("/admin/materials");
  });
}

export async function saveCategory(fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("admin");
    const v = parse(z.object({ name_en: f.text(60, 2), name_hi: f.text(60, 2) }), fd);
    const slug = v.name_en.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || crypto.randomUUID().slice(0, 8);
    await run(db().from("categories").insert({ ...v, slug }));
    updateTag(SHOP);
    return saved();
  });
}

export async function settle(supplierId: string, until: string, expected: number, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("admin");
    const v = parse(z.object({ method: z.enum(["upi", "neft", "imps", "rtgs", "cash", "cheque", "adjusted"], "v_choose"), reference: f.optional(80), note: f.optional(300) }), fd);
    if (expected !== 0 && !["cash", "adjusted"].includes(v.method)) parse(z.object({ reference: f.text(80, 4) }), fd);
    await rpc("create_settlement", {
      p_admin: me.id, p_supplier: z.uuid().parse(supplierId), p_until: z.iso.date().parse(until), p_expected: z.number().int().parse(expected),
      p_method: v.method, p_reference: v.reference, p_note: v.note,
    });
    after(async () => notify(await supplierUsers(supplierId), "settled", { total: money(expected), reference: v.reference }, "/supplier/payouts"));
    return { ok: true, message: (await getT()).t("settled_done") };
  });
}

export async function saveSettings(fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("admin");
    const v = parse(z.object({
      business_name: f.text(120, 2), owner_name: f.optional(80), phone: f.phoneOptional, whatsapp: f.phoneOptional, email: f.email,
      address_en: f.optional(400), address_hi: f.optional(400), about_en: f.optional(3000), about_hi: f.optional(3000), gstin: f.gstin.refine((g) => !g || g.startsWith("22"), "v_gstin_state"), pan: f.optional(10),
      map_url: f.url, map_pin: z.preprocess((x) => String(x ?? "").replace(/\s/g, ""), z.string().regex(/^$|^-?\d{1,2}(\.\d+)?,-?\d{1,3}(\.\d+)?$/, "v_map_pin")), hours_en: f.optional(120), hours_hi: f.optional(120), service_area_en: f.text(300), service_area_hi: f.optional(300),
      cod_min_percent: f.int(20, 100),
      gateway_fee_bp: z.preprocess((x) => (/^\d{1,2}(\.\d{1,2})?$/.test(String(x).trim()) ? Math.round(Number(x) * 100) : NaN), z.number("v_number").max(1000, "v_number_range")),
      orders_open: f.check,
    }), fd);
    await run(db().from("settings").update(v).eq("id", 1));
    updateTag(SHOP);
    return saved();
  });
}

export async function saveOffers(fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("admin");
    const v = parse(z.object({
      offer_first_on: f.check, offer_first_max: f.rupees(1000).refine((n) => n <= 10000000, "v_number_range"),
      offer_big_on: f.check, offer_big_min: f.rupees(100000), offer_big_max: f.rupees(1000).refine((n) => n <= 10000000, "v_number_range"),
      offer_loyal_on: f.check, offer_loyal_orders: f.int(1, 100), offer_loyal_min: f.rupees(), offer_loyal_off: f.rupees(1000).refine((n) => n <= 10000000, "v_number_range"),
      offer_keep_percent: f.int(0, 100), offers_until: z.preprocess((x) => String(x ?? "").trim() || null, z.iso.date("v_day").nullable()),
    }), fd);
    await run(db().from("settings").update(v).eq("id", 1));
    updateTag(SHOP);
    return saved();
  });
}

export async function setReviewHidden(id: string, hidden: boolean): Promise<ActionResult> {
  return safe(async () => { await assertRole("admin"); await run(db().from("reviews").update({ is_hidden: !!hidden }).eq("id", z.uuid().parse(id))); return saved(); });
}
export async function setUserActive(id: string, active: boolean): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("admin");
    await run(db().from("profiles").update({ is_active: !!active }).eq("id", z.uuid().parse(id)).neq("role", "admin"));
    return saved();
  });
}
export async function setUserPassword(id: string, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("admin");
    const { password } = parse(z.object({ password: f.password }), fd);
    const u = await run<Profile | null>(db().from("profiles").select("*").eq("id", z.uuid().parse(id)).neq("role", "admin").maybeSingle());
    if (!u) throw new AppError("NOT_ALLOWED");
    const { error } = await db().auth.admin.updateUserById(u.id, { password });
    if (error) throw error;
    return { ok: true, message: (await getT()).t("password_changed") };
  });
}

export async function savePincode(existing: string | null, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    await assertRole("admin");
    const v = parse(z.object({ area_name: f.optional(120), area_name_hi: f.optional(120) }), fd);
    if (existing) await run(db().from("service_pincodes").update(v).eq("pincode", existing));
    else await run(db().from("service_pincodes").insert({ ...v, ...parse(z.object({ pincode: f.pincode }), fd) }));
    updateTag(SHOP);
    return saved();
  });
}
export async function setPincodeActive(pincode: string, active: boolean): Promise<ActionResult> {
  return safe(async () => { await assertRole("admin"); await run(db().from("service_pincodes").update({ is_active: !!active }).eq("pincode", String(pincode))); updateTag(SHOP); return saved(); });
}

const tellMoved = (orderId: string, oldSupplier: string) => after(async () => {
  await notifyNewOrder(orderId, ["supplier"]);
  await notifyOrder(orderId, "reassigned", ["customer"]);
  await notifyTakenBack(orderId, oldSupplier);
});

/** Gives an order to any other supplier, at the rates the admin agreed with them. */
export async function reassignOrderTo(orderId: string, itemIds: string[], fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("admin"), ids = z.array(z.uuid()).min(1).max(100).parse(itemIds);
    const v = parse(z.object({ supplier_id: f.id, delivery: f.rupees(), ...Object.fromEntries(ids.map((i) => [`rate_${i}`, f.rupees(1)])) }), fd) as Record<string, string | number>;
    const oldSupplier = await rpc<string>("reassign_order_to", {
      p_order: z.uuid().parse(orderId), p_admin: me.id, p_supplier: v.supplier_id, p_rates: Object.fromEntries(ids.map((i) => [i, v[`rate_${i}`]])), p_delivery: v.delivery,
    });
    tellMoved(orderId, oldSupplier);
    return { ok: true, message: (await getT()).t("reassigned_done") };
  });
}

/** Gives an order to a supplier who has it all at a listed rate. The client's price does not change; expectedPayout is what the admin saw on screen. */
export async function reassignOrder(orderId: string, supplierId: string, expectedPayout: number): Promise<ActionResult> {
  return safe(async () => {
    const me = await assertRole("admin");
    const oldSupplier = await rpc<string>("reassign_order", {
      p_order: z.uuid().parse(orderId), p_admin: me.id, p_supplier: z.uuid().parse(supplierId), p_expected_payout: z.number().int().parse(expectedPayout),
    });
    tellMoved(orderId, oldSupplier);
    return { ok: true, message: (await getT()).t("reassigned_done") };
  });
}
