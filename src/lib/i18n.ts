import { en } from "@/i18n/en";
import { hi } from "@/i18n/hi";
import type { Locale } from "./types";

export type Key = keyof typeof en;
export type Params = Record<string, string | number>;
export type T = (key: Key, params?: Params) => string;

export const dicts: Record<Locale, Record<Key, string>> = { en, hi };
export const fill = (s: string, p?: Params) => (p ? s.replace(/\{(\w+)\}/g, (m, k) => (k in p ? String(p[k]) : m)) : s);
export const translator = (l: Locale): T => (key, params) => fill(dicts[l][key] ?? en[key], params);
export const isKey = (k: string): k is Key => k in en;

/** "1 bag", "20 bags". */
export const unitFor = (t: T, unit: string, qty: number) => t(`${Number(qty) === 1 ? "u" : "us"}_${unit}` as Key);

/** Picks name_hi / name_en style fields, falling back to English when Hindi is empty. */
export const pick = (l: Locale, enText: string, hiText?: string | null) => (l === "hi" && hiText ? hiText : enText);
