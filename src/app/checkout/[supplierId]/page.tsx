import { CheckoutForm } from "./form";
import { Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { getT } from "@/lib/locale";
import { getPincodes, getSettings } from "@/lib/settings";
import type { OrderRow, Site } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("checkout") });

export default async function Checkout({ params }: PageProps<"/checkout/[supplierId]">) {
  const { supplierId } = await params;
  const me = await requireRole("customer", `/checkout/${supplierId}`);
  const [{ t }, s, pins, sites, last] = await Promise.all([getT(), getSettings(), getPincodes(), run<Site[]>(db().from("client_sites").select("id,label,contact_name,contact_phone,address,landmark,pincode").eq("customer_id", me.id).order("created_at")),
    run<Pick<OrderRow, "contact_name" | "contact_phone" | "address" | "landmark" | "pincode" | "buyer_gstin"> | null>(
      db().from("orders").select("contact_name,contact_phone,address,landmark,pincode,buyer_gstin").eq("customer_id", me.id).order("created_at", { ascending: false }).limit(1).maybeSingle())]);
  return <Page title={t("checkout")}><CheckoutForm supplierId={supplierId} percent={s.cod_min_percent} pincodes={pins} sites={sites} open={s.orders_open} last={last ?? { contact_name: me.full_name, contact_phone: me.phone, address: "", landmark: "", pincode: "", buyer_gstin: "" }} /></Page>;
}
