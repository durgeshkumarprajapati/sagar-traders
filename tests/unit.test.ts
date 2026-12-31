import { createHmac } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { cleanPhone, gatewayFee, gstinOk, lineTotal, minAdvance, money, toPaise, todayIST } from "@/lib/format";
import { invoicePdf, taxSplit } from "@/lib/invoice-pdf";
import { dicts } from "@/lib/i18n";
import { legal } from "@/i18n/legal";
import type { InvoiceSnapshot } from "@/lib/types";

describe("money", () => {
  it("reads and shows rupees without rounding drift", () => {
    expect(toPaise("286")).toBe(28600); expect(toPaise("₹1,286.5")).toBe(128650); expect(toPaise("0.1")).toBe(10);
    for (const bad of ["", "-5", "1.234", "abc", "1e5"]) expect(toPaise(bad)).toBeNull();
    expect(money(28600)).toBe("₹286"); expect(money(12345650)).toBe("₹1,23,456.50"); expect(money(-100)).toBe("−₹1");
  });
  it("multiplies fractional quantities and rounds the advance up", () => {
    expect(lineTotal(2.5, 5650)).toBe(14125); expect(lineTotal(0.33, 5201)).toBe(1716);
    expect(minAdvance(28600, 20)).toBe(5800); expect(minAdvance(100, 20)).toBe(100);
    expect(gatewayFee(28600, 236)).toBe(675);
  });
});
it("cleans Indian mobile numbers", () => {
  for (const ok of ["9876543210", "+91 98765 43210", "09876543210", "91-9876543210"]) expect(cleanPhone(ok)).toBe("9876543210");
  for (const bad of ["12345", "1234567890", "98765432101", ""]) expect(cleanPhone(bad)).toBeNull();
});
it("catches mistyped and made-up GSTINs", () => {
  expect(gstinOk("27AAPFU0939F1ZV")).toBe(true); expect(gstinOk("22AAAAA0000A1ZC")).toBe(true);
  for (const bad of ["27AAPFU0939F1ZW", "23ABCDE1234F1Z5", "22AAAAA0000A1Z", ""]) expect(gstinOk(bad)).toBe(false);
});
it("uses the Indian date near midnight", () => { expect(todayIST(new Date("2026-12-28T18:29:00Z"))).toBe("2026-12-28"); expect(todayIST(new Date("2026-12-28T18:31:00Z"))).toBe("2026-12-29"); });
it("has every message and policy in both languages, with the same blanks", () => {
  const blanks = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
  for (const k of Object.keys(dicts.en) as (keyof typeof dicts.en)[]) { expect(dicts.hi[k], k).toBeTruthy(); expect(blanks(dicts.hi[k]), k).toBe(blanks(dicts.en[k])); }
  for (const d of Object.values(legal)) expect(d.hi.length).toBe(d.en.length);
});

const snap: InvoiceSnapshot = {
  seller: { name: "Sagar Traders", address: "Raipur", phone: "9876543210", email: "", gstin: "22AAAAA0000A1ZC" }, supplier: { name: "Supplier", phone: "9000000001", gstin: "" },
  customer: { name: "रमेश साहू", phone: "9000000009", address: "मकान 12, शंकर नगर", landmark: "", pincode: "492001", gstin: "" }, order_no: "ST1001", ordered_at: "2026-12-29T05:00:00Z", delivered_at: "2026-12-29T09:00:00Z",
  items: [{ name: "Cement", brand: "", unit: "bag", hsn: "2523", gst_rate: 18, qty: 20, price: 28600, total: 572000 }, { name: "Sand", brand: "", unit: "cft", hsn: "2505", gst_rate: 5, qty: 100, price: 5500, total: 550000 }],
  items_total: 1122000, delivery_fee: 30000, total: 1152000, paid_online: 230400, paid_cash: 921600,
};
it("splits GST so that tax and taxable value add back to the total", () => {
  const parts = taxSplit(snap);
  expect(parts.reduce((n, p) => n + p.taxable + p.cgst + p.sgst, 0)).toBe(snap.total);
  expect(parts.map((p) => p.rate)).toEqual([5, 18]);
});
it("takes a discount off the tax as well", () => {
  for (const [offer, discount] of [["first", 5000], ["loyal", 12345]] as const) {
    const s = { ...snap, delivery_fee: 30000, discount, offer, total: snap.items_total + 30000 - discount };
    expect(taxSplit(s).reduce((n, p) => n + p.taxable + p.cgst + p.sgst, 0)).toBe(s.total);
  }
});
it("makes a PDF, including Hindi names and long orders", async () => {
  const pdf = await invoicePdf("ST/2026-27/0001", "2026-12-29T09:00:00Z", { ...snap, items: Array.from({ length: 50 }, () => snap.items[0]) });
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdf.length).toBeGreaterThan(12000); // fonts are embedded, so the text is visible
});

describe("Razorpay signatures", () => {
  beforeAll(() => { process.env.RAZORPAY_KEY_SECRET = "s1"; process.env.RAZORPAY_WEBHOOK_SECRET = "s2"; });
  it("accepts only the right signature", async () => {
    const { checkoutSignatureOk, webhookSignatureOk } = await import("@/lib/razorpay");
    const sign = (k: string, b: string) => createHmac("sha256", k).update(b).digest("hex");
    expect(checkoutSignatureOk("o1", "p1", sign("s1", "o1|p1"))).toBe(true);
    expect(checkoutSignatureOk("o1", "p2", sign("s1", "o1|p1"))).toBe(false);
    expect(webhookSignatureOk("{}", sign("s2", "{}"))).toBe(true); expect(webhookSignatureOk("{}", "")).toBe(false);
  });
});
