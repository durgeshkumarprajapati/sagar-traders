import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import { offDelivery } from "./deals";
import { dateOnly, money, qtyText } from "./format";
import { translator, unitFor } from "./i18n";
import type { InvoiceSnapshot } from "./types";

const GREEN = "#0b3d2e", INK = "#13251b", RULE = "#b9cdc1";
const font = (f: string) => path.join(process.cwd(), "assets/fonts", f);

/** Splits text so Hindi letters and the rupee sign use the Devanagari font. */
const runs = (s: string) => s.match(/[\u0900-\u097F\u200c\u200d\u20B9]+|[^\u0900-\u097F\u200c\u200d\u20B9]+/g) ?? [""];
const isDeva = (s: string) => /[\u0900-\u097F\u20B9]/.test(s);

/** Totals per GST rate. Prices already include GST, and Raipur sales are within the state, so tax is half CGST, half SGST. */
export function taxSplit(s: InvoiceSnapshot) {
  const map = new Map<number, number>();
  const add = (rate: number, amt: number) => amt && map.set(rate, (map.get(rate) ?? 0) + amt);
  const off = s.discount ?? 0, carriage = s.delivery_fee - offDelivery(s.offer, off);
  let left = off - offDelivery(s.offer, off), sum = s.items_total + carriage;
  // A discount on the whole order lowers every line in the same proportion, so the tax is worked out on what the client really pays.
  for (const [rate, gross] of [...s.items.map((i) => [Number(i.gst_rate), i.total]), [18, carriage]]) {
    const cut = sum > 0 ? Math.round((left * gross) / sum) : 0;
    add(rate, gross - cut); left -= cut; sum -= gross;
  }
  return [...map].sort((a, b) => a[0] - b[0]).map(([rate, gross]) => {
    const taxable = Math.round((gross * 100) / (100 + rate));
    const cgst = Math.floor((gross - taxable) / 2);
    return { rate, taxable, cgst, sgst: gross - taxable - cgst };
  });
}

export function invoicePdf(no: string, issued: string, s: InvoiceSnapshot): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 40, font: font("anek-devanagari-latin-400-normal.ttf"), info: { Title: `Invoice ${no}`, Author: s.seller.name } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((res, rej) => { doc.on("data", (c: Buffer) => chunks.push(c)); doc.on("end", () => res(Buffer.concat(chunks))); doc.on("error", rej); });
  for (const w of [400, 700]) { doc.registerFont(`l${w}`, font(`anek-devanagari-latin-${w}-normal.ttf`)); doc.registerFont(`d${w}`, font(`anek-devanagari-devanagari-${w}-normal.ttf`)); }

  type O = { size?: number; bold?: boolean; color?: string; w?: number; align?: "left" | "right" };
  const width = (t: string, o: O) => runs(t).reduce((n, r) => n + doc.font((isDeva(r) ? "d" : "l") + (o.bold ? 700 : 400)).fontSize(o.size ?? 9.5).widthOfString(r), 0);
  const line = (t: string, x: number, y: number, o: O) => {
    let cx = o.align === "right" && o.w ? x + o.w - width(t, o) : x;
    doc.fillColor(o.color ?? INK);
    for (const r of runs(t)) {
      doc.font((isDeva(r) ? "d" : "l") + (o.bold ? 700 : 400)).fontSize(o.size ?? 9.5).text(r, cx, y, { lineBreak: false });
      cx += doc.widthOfString(r);
    }
  };
  /** Word-wrapped text. Returns the height used. */
  const text = (t: string, x: number, y: number, o: O = {}) => {
    const lh = (o.size ?? 9.5) * 1.35, lines: string[] = [];
    let cur = "";
    for (const word of t.replace(/\s+/g, " ").trim().split(" ")) {
      const next = cur ? `${cur} ${word}` : word;
      if (o.w && cur && width(next, o) > o.w) { lines.push(cur); cur = word; } else cur = next;
    }
    lines.push(cur);
    lines.forEach((l, i) => line(l, x, y + i * lh, o));
    return lines.length * lh;
  };
  const rule = (y: number) => doc.moveTo(40, y).lineTo(555, y).lineWidth(0.7).strokeColor(RULE).stroke();

  // Heading band
  const taxed = !!s.seller.gstin;
  doc.rect(0, 0, 595.28, 104).fill(GREEN);
  text(s.seller.name, 40, 24, { size: 22, bold: true, color: "#fff", w: 330 });
  text([s.seller.address, s.seller.phone && `Phone ${s.seller.phone}`, taxed && `GSTIN ${s.seller.gstin}`].filter(Boolean).join(", "), 40, 56, { size: 9, color: "#fff", w: 330 });
  text(taxed ? "Tax invoice" : "Invoice", 385, 24, { size: 16, bold: true, color: "#fff", w: 170, align: "right" });
  text(no, 385, 48, { size: 10.5, color: "#fff", w: 170, align: "right" });
  text(`Date ${dateOnly(issued)}`, 385, 63, { size: 9, color: "#fff", w: 170, align: "right" });
  text(`Order ${s.order_no}`, 385, 77, { size: 9, color: "#fff", w: 170, align: "right" });

  let y = 124;
  const party = (title: string, x: number, name: string, rows: (string | false)[]) => {
    let yy = y; yy += text(title, x, yy, { size: 9, color: GREEN, bold: true }) + 2; yy += text(name, x, yy, { size: 11.5, bold: true, w: 240 });
    for (const r of rows) if (r) yy += text(r, x, yy, { w: 240 });
    return yy;
  };
  const a = party("Billed and delivered to", 40, s.customer.name, [s.customer.address, s.customer.landmark && `Near ${s.customer.landmark}`, `Raipur ${s.customer.pincode}`, `Phone ${s.customer.phone}`, s.customer.gstin && `GSTIN ${s.customer.gstin}`]);
  const b = party("Material supplied by", 315, s.supplier.name, [`Phone ${s.supplier.phone}`, s.supplier.gstin && `GSTIN ${s.supplier.gstin}`, `Delivered ${dateOnly(s.delivered_at)}`]);
  y = Math.max(a, b) + 16;

  const cols = { item: 40, hsn: 270, qty: 318, rate: 395, amt: 475 };
  const head = () => {
    doc.rect(40, y, 515, 20).fill(GREEN);
    const o = { bold: true, color: "#fff", size: 9 } as const;
    line("Material", cols.item + 8, y + 4, o); line("HSN", cols.hsn, y + 4, o);
    line("Quantity", cols.qty, y + 4, { ...o, w: 72, align: "right" }); line("Rate", cols.rate, y + 4, { ...o, w: 72, align: "right" }); line("Amount", cols.amt, y + 4, { ...o, w: 72, align: "right" });
    y += 26;
  };
  const room = (h: number, again = false) => { if (y + h > 790) { doc.addPage(); y = 40; if (again) head(); } };
  head();
  for (const i of s.items) {
    room(34, true);
    const h = text(i.name, cols.item + 8, y, { w: 212 });
    line(i.hsn || "", cols.hsn, y, {}); line(`${qtyText(i.qty)} ${unitFor(translator("en"), i.unit, i.qty)}`, cols.qty, y, { w: 72, align: "right" });
    line(money(i.price), cols.rate, y, { w: 72, align: "right" }); line(money(i.total), cols.amt, y, { w: 72, align: "right" });
    y += h + 5; rule(y); y += 6;
  }

  room(150);
  const total = (l: string, v: number, bold = false) => { line(l, 330, y, { bold, size: bold ? 12 : 9.5 }); line(money(v), 435, y, { bold, size: bold ? 12 : 9.5, w: 112, align: "right" }); y += bold ? 20 : 15; };
  const top = y;
  total("Material total", s.items_total);
  if (s.delivery_fee) total("Delivery", s.delivery_fee);
  if (s.discount) total(offDelivery(s.offer, s.discount) ? "Offer on delivery" : "Discount", -s.discount);
  total("Total", s.total, true);
  if (s.paid_online) total("Paid online", s.paid_online);
  if (s.paid_cash) total("Paid in cash", s.paid_cash);
  let ty = top;
  if (taxed) {
    line("GST included in the prices above", 40, ty, { bold: true, color: GREEN, size: 9 }); ty += 15;
    for (const r of taxSplit(s)) {
      line(`${r.rate}% on ${money(r.taxable)}`, 40, ty, { size: 9 }); ty += 12;
      line(`CGST ${money(r.cgst)}, SGST ${money(r.sgst)}`, 48, ty, { size: 9 }); ty += 14;
    }
  }
  y = Math.max(y, ty) + 14; room(40); rule(y); y += 10;
  text(`This is a computer-generated invoice and needs no signature. For any question about this order, contact ${s.seller.name}${s.seller.phone ? ` on ${s.seller.phone}` : ""}.`, 40, y, { size: 8.5, w: 515 });
  doc.end();
  return done;
}
