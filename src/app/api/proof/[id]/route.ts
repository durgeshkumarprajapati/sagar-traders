import { getProfile } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { photos } from "@/lib/photo";

/** Delivery photos are private: only the order's client, its supplier and the admin can open them. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, me = await getProfile();
  const none = () => new Response("Photo not found", { status: 404 });
  if (!me || !/^[0-9a-f-]{36}$/.test(id)) return none();
  const p = await run<{ order_id: string; path: string } | null>(db().from("order_proofs").select("order_id,path").eq("id", id).maybeSingle());
  if (!p) return none();
  const o = await run<{ customer_id: string; supplier_id: string }>(db().from("orders").select("customer_id,supplier_id").eq("id", p.order_id).single());
  if (me.role !== "admin" && !(me.role === "customer" && o.customer_id === me.id) && !(me.role === "supplier" && o.supplier_id === me.supplier_id)) return none();
  const { data } = await photos("proofs").download(p.path);
  if (!data) return none();
  return new Response(data, { headers: { "Content-Type": `image/${p.path.split(".").pop()}`, "Cache-Control": "private, max-age=86400" } });
}
