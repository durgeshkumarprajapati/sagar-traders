import "server-only";
import { db, run } from "./db";
import { invoicePdf } from "./invoice-pdf";
import type { InvoiceSnapshot } from "./types";

export type Invoice = { id: string; order_id: string; invoice_no: string; issued_at: string; snapshot: InvoiceSnapshot; pdf_path: string; customer_sent_at: string | null; supplier_sent_at: string | null };

/** The invoice PDF. It is made once, kept in private storage, and the same file is served from then on. */
export async function savedInvoice(orderId: string): Promise<{ inv: Invoice; pdf: Buffer }> {
  const inv = await run<Invoice>(db().from("invoices").select("*").eq("order_id", orderId).single());
  const store = db().storage.from("invoices");
  if (inv.pdf_path) {
    const { data } = await store.download(inv.pdf_path);
    if (data) return { inv, pdf: Buffer.from(await data.arrayBuffer()) };
  }
  const pdf = await invoicePdf(inv.invoice_no, inv.issued_at, inv.snapshot);
  const path = `${inv.invoice_no.replaceAll("/", "-")}.pdf`;
  const up = await store.upload(path, pdf, { contentType: "application/pdf", upsert: true });
  if (up.error) console.error("Invoice PDF not stored", up.error); // the client still gets it; the next opening tries again
  else await run(db().from("invoices").update({ pdf_path: path }).eq("id", inv.id));
  return { inv, pdf };
}
