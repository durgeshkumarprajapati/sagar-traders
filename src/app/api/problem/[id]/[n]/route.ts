import { getProfile } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { photos } from "@/lib/photo";

/** Problem photos are private: only the order's client, its supplier and the admin can open them. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await params, me = await getProfile();
  const none = () => new Response("Photo not found", { status: 404 });
  if (!me || !/^[0-9a-f-]{36}$/.test(id) || !/^[0-2]$/.test(n)) return none();
  const p = await run<{ order_id: string; photos: string[] } | null>(db().from("order_problems").select("order_id,photos").eq("id", id).maybeSingle());
  const path = p?.photos[Number(n)];
  if (!p || !path) return none();
  const o = await run<{ customer_id: string; supplier_id: string }>(db().from("orders").select("customer_id,supplier_id").eq("id", p.order_id).single());
  if (me.role !== "admin" && !(me.role === "customer" && o.customer_id === me.id) && !(me.role === "supplier" && o.supplier_id === me.supplier_id)) return none();
  const { data } = await photos("proofs").download(path);
  if (!data) return none();
  return new Response(data, { headers: { "Content-Type": `image/${path.split(".").pop()}`, "Cache-Control": "private, max-age=86400" } });
}
