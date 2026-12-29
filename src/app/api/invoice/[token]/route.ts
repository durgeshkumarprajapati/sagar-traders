import { db, run } from "@/lib/db";
import { savedInvoice } from "@/lib/invoice-store";

/** The long random token is the permission, so the link opens straight from WhatsApp. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token)) return new Response("Invoice not found", { status: 404 });
  const row = await run<{ order_id: string } | null>(db().from("invoices").select("order_id").eq("token", token).maybeSingle());
  if (!row) return new Response("Invoice not found", { status: 404 });
  const { inv, pdf } = await savedInvoice(row.order_id);
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Invoice-${inv.invoice_no.replaceAll("/", "-")}.pdf"`, "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex" },
  });
}
