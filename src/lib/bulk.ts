import "server-only";
import { db, run } from "./db";
import type { BulkQuote, BulkRequest } from "./types";

/** What a supplier may know about a request. The client's name, phone and address stay with the admin until there is an order. */
export type AskedRequest = Omit<BulkRequest, "customer_id" | "customer_name" | "customer_phone" | "customer_locale">;
const COLS = "id,material_id,qty,pincode,needed_by,note,status,created_at,name_en,name_hi,unit,image_url,category_id,category_slug,order_id,order_no,order_status";

/** Open requests for the kinds of material this supplier sells, and every price they have sent. */
export async function bulkForSupplier(supplierId: string) {
  const [mine, quotes] = await Promise.all([
    run<{ material_id: string }[]>(db().from("offers").select("material_id").eq("supplier_id", supplierId).eq("is_active", true)),
    run<BulkQuote[]>(db().from("bulk_quotes").select("id,request_id,supplier_id,supplier_rate,delivery_fee,valid_until,note,status,reason,created_at").eq("supplier_id", supplierId).order("created_at", { ascending: false }).limit(100))]);
  const cats = mine.length ? await run<{ category_id: string }[]>(db().from("materials").select("category_id").in("id", mine.map((x) => x.material_id))) : [];
  const [open, answered, orders] = await Promise.all([
    cats.length ? run<AskedRequest[]>(db().from("bulk_request_list").select(COLS).eq("status", "open").is("order_id", null).in("category_id", [...new Set(cats.map((x) => x.category_id))]).order("created_at", { ascending: false }).limit(100)) : [],
    quotes.length ? run<AskedRequest[]>(db().from("bulk_request_list").select(COLS).in("id", [...new Set(quotes.map((q) => q.request_id))])) : [],
    quotes.length ? run<{ id: string; order_no: string; bulk_quote_id: string; placed_at: string | null; status: string }[]>(db().from("orders").select("id,order_no,bulk_quote_id,placed_at,status").in("bulk_quote_id", quotes.map((q) => q.id))) : []]);
  return { open, quotes, answered, orders: orders.filter((o) => o.placed_at) };
}
