import type { Locale } from "./types";

const two = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const zero = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** Paise to "₹1,250" or "₹1,250.50". */
export const money = (paise: number) =>
  (paise < 0 ? "−₹" : "₹") + (paise % 100 === 0 ? zero : two).format(Math.abs(paise) / 100);

/** "286", "286.5" or "1,286.50" to paise. Returns null if it is not a valid amount. */
export function toPaise(input: string): number | null {
  const s = input.replace(/[₹,\s]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const [r, p = ""] = s.split(".");
  return Number(r) * 100 + Number(p.padEnd(2, "0"));
}
export const fromPaise = (p: number) => (p % 100 === 0 ? String(p / 100) : (p / 100).toFixed(2));
export const qtyText = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);

const TZ = "Asia/Kolkata";
export const dateTime = (iso: string, l: Locale = "en") =>
  new Intl.DateTimeFormat(l === "hi" ? "hi-IN-u-nu-latn" : "en-IN", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
export const dateOnly = (iso: string, l: Locale = "en") =>
  new Intl.DateTimeFormat(l === "hi" ? "hi-IN-u-nu-latn" : "en-IN", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
/** Today's date in India as YYYY-MM-DD. */
export const todayIST = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);

/** The first day a supplier can deliver on, by their normal delivery time. The same rule as place_order() in the database. */
export const firstDay = (normalHours: number, now = Date.now()) => todayIST(new Date(now + normalHours * 36e5));

export const DECIMAL_UNITS = ["kg", "tonne", "quintal", "cft", "brass", "sqft", "litre", "metre"];
export const UNITS = ["bag", "piece", "kg", "tonne", "quintal", "cft", "brass", "sqft", "litre", "bucket", "truck", "bundle", "metre"];

/** The same rounding as place_order() in the database. */
export const lineTotal = (qty: number, paise: number) => Math.round((Math.round(qty * 100) * paise) / 100);
export const minAdvance = (total: number, percent: number) => Math.min(total, Math.ceil((total * percent) / 100 / 100) * 100);
export const gatewayFee = (paise: number, bp: number) => Math.round((paise * bp) / 10000);

/** Accepts +91, 0 prefix, spaces and dashes. Returns ten digits or null. */
export function cleanPhone(input: string): string | null {
  let d = input.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
export const waLink = (phone: string, text: string) => `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Checks the shape of a GSTIN and its last character, which is calculated from the other fourteen. */
export function gstinOk(g: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) { const p = DIGITS.indexOf(g[i]) * (i % 2 ? 2 : 1); sum += Math.floor(p / 36) + (p % 36); }
  return DIGITS[(36 - (sum % 36)) % 36] === g[14];
}
