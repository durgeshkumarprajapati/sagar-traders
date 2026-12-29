import "server-only";
import { cookies } from "next/headers";
import { translator } from "./i18n";
import type { Locale } from "./types";

export async function getLocale(): Promise<Locale> {
  return (await cookies()).get("lang")?.value === "hi" ? "hi" : "en";
}
/** Dark mode is a choice on each device, kept in a cookie so the page arrives in the right colours. */
export const isDark = async () => (await cookies()).get("theme")?.value === "dark";
export async function getT() {
  const l = await getLocale();
  return { l, t: translator(l) };
}
