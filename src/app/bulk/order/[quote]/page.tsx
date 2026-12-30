import { notFound, redirect } from "next/navigation";
import { CheckoutForm } from "@/app/checkout/[supplierId]/form";
import { Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { todayIST } from "@/lib/format";
import { getT } from "@/lib/locale";
import { getPincodes, getSettings } from "@/lib/settings";
import type { BulkQuote, BulkRequest, OrderRow, PublicOffer, Site, Supplier } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("checkout") });

/** Checkout for an agreed bulk price. The same form as the cart, with the material, quantity, price and PIN code fixed. */
export default async function BulkOrder({ params }: PageProps<"/bulk/order/[quote]">) {
  const { quote } = await params, me = await requireRole("customer", `/bulk/order/${quote}`);
  if (!/^[0-9a-f-]{36}$/.test(quote)) notFound();
  const q = await run<BulkQuote | null>(db().from("bulk_quotes").select("*").eq("id", quote).maybeSingle());
  const r = q && (await run<BulkRequest | null>(db().from("bulk_request_list").select("*").eq("id", q.request_id).eq("customer_id", me.id).maybeSingle()));
  if (!q || !r) notFound();
  if (r.order_id) redirect(`/orders/${r.order_id}`);
  if (r.status !== "open" || q.status !== "shared" || q.valid_until < todayIST()) redirect(`/bulk/${r.id}`);
  const [{ t }, s, pins, sup, sites, last] = await Promise.all([getT(), getSettings(), getPincodes(), run<Supplier>(db().from("suppliers").select("*").eq("id", q.supplier_id).single()),
    run<Site[]>(db().from("client_sites").select("id,label,contact_name,contact_phone,address,landmark,pincode").eq("customer_id", me.id).eq("pincode", r.pincode).order("created_at")),
    run<Pick<OrderRow, "contact_name" | "contact_phone" | "address" | "landmark" | "pincode" | "buyer_gstin"> | null>(
      db().from("orders").select("contact_name,contact_phone,address,landmark,pincode,buyer_gstin").eq("customer_id", me.id).order("created_at", { ascending: false }).limit(1).maybeSingle())]);
  if (sup.paused_at || !sup.is_active) redirect(`/bulk/${r.id}`);
  const here = last?.pincode === r.pincode;
  // Only what the client may know goes to the browser: one price, not the supplier's rate and the commission apart.
  const offer: PublicOffer = {
    id: q.id, material_id: r.material_id, supplier_id: q.supplier_id, sell_price: q.supplier_rate + (q.commission ?? 0), min_qty: Number(r.qty), in_stock: true, updated_at: q.created_at,
    name_en: r.name_en, name_hi: r.name_hi, brand: "", unit: r.unit, image_url: r.image_url, category_slug: r.category_slug, supplier_name: sup.name, supplier_name_hi: sup.name_hi, supplier_address: "",
    delivery_fee: q.delivery_fee, offers_urgent: false, urgent_fee: 0, normal_hours: sup.normal_hours, urgent_hours: sup.urgent_hours, rating: 0, review_count: 0, supplier_closed: false,
  };
  return <Page title={t("checkout")}><CheckoutForm supplierId={q.supplier_id} percent={s.cod_min_percent} pincodes={pins} sites={sites} open={s.orders_open} bulk={{ quoteId: q.id, qty: Number(r.qty), pincode: r.pincode, offer }}
    last={{ contact_name: last?.contact_name ?? me.full_name, contact_phone: last?.contact_phone ?? me.phone, address: here ? last.address : "", landmark: here ? last.landmark : "", pincode: r.pincode, buyer_gstin: last?.buyer_gstin ?? "" }} /></Page>;
}
