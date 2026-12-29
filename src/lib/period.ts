import { todayIST } from "./format";

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;

/** Dates from the address bar. None: the default. An empty "from": everything till today. */
export function readPeriod(sp: Record<string, string | string[] | undefined>, fallback: string) {
  const today = todayIST();
  let from = sp.from === undefined ? fallback : isDay(sp.from) ? sp.from : "", to = isDay(sp.to) && sp.to <= today ? sp.to : today;
  if (from > to) [from, to] = [to, from > today ? today : from];
  return { from, to, today };
}
