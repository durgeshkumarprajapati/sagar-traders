import "server-only";
import { env, live } from "./env";
import { db, run } from "./db";
import { money } from "./format";
import { savedInvoice } from "./invoice-store";
import type { Locale, OrderRow } from "./types";

async function call(path: string, body: FormData | object): Promise<{ id?: string }> {
  const isForm = body instanceof FormData;
  const res = await fetch(`${env.whatsapp.base}/${env.whatsapp.phoneId}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.whatsapp.token}`, ...(isForm ? {} : { "Content-Type": "application/json" }) },
    body: isForm ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${json?.error?.message ?? "unknown"}`);
  return json;
}
const template = (phone: string, name: string, lang: Locale, components: object[]) =>
  call("messages", { messaging_product: "whatsapp", to: `91${phone}`, type: "template", template: { name, language: { code: lang }, components } });

export const sendCode = (phone: string, code: string, lang: Locale) =>
  template(phone, env.whatsapp.otpTemplate, lang, [
    { type: "body", parameters: [{ type: "text", text: code }] },
    { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
  ]);

/** Sends the invoice PDF to the client and the supplier. Records what was sent so a retry only sends what is missing. */
export async function sendInvoice(orderId: string): Promise<boolean> {
  if (!live.whatsapp()) return false;
  try {
    const o = await run<OrderRow>(db().from("order_list").select("*").eq("id", orderId).single());
    const { inv, pdf } = await savedInvoice(orderId);
    const filename = `Invoice-${inv.invoice_no.replaceAll("/", "-")}.pdf`;
    const form = new FormData();
    form.set("messaging_product", "whatsapp");
    form.set("type", "application/pdf");
    form.set("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), filename);
    const media = await call("media", form);
    const send = (phone: string, name: string, lang: Locale) => template(phone, env.whatsapp.invoiceTemplate, lang, [
      { type: "header", parameters: [{ type: "document", document: { id: media.id, filename } }] },
      { type: "body", parameters: [name, o.order_no, inv.invoice_no, money(o.total)].map((text) => ({ type: "text", text })) },
    ]);
    if (!inv.customer_sent_at) {
      await send(o.customer_phone, o.customer_name, o.customer_locale);
      await run(db().from("invoices").update({ customer_sent_at: new Date().toISOString() }).eq("id", inv.id));
    }
    if (!inv.supplier_sent_at) {
      await send(o.supplier_phone, o.supplier_name, "en");
      await run(db().from("invoices").update({ supplier_sent_at: new Date().toISOString() }).eq("id", inv.id));
    }
    await run(db().from("invoices").update({ send_error: "" }).eq("id", inv.id));
    return true;
  } catch (e) {
    console.error("Invoice WhatsApp failed", orderId, e);
    await db().from("invoices").update({ send_error: (e as Error).message.slice(0, 300) }).eq("order_id", orderId);
    return false;
  }
}
