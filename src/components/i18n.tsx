"use client";
import { createContext, use, useMemo } from "react";
import { fill, type Key, type T } from "@/lib/i18n";
import type { Locale } from "@/lib/types";

const Ctx = createContext<{ l: Locale; t: T }>({ l: "en", t: (k) => k });

export function I18n({ locale, words, children }: { locale: Locale; words: () => Record<Key, string>; children: React.ReactNode }) {
  const value = useMemo(() => { const dict = words(); return { l: locale, t: ((k, p) => fill(dict[k] ?? k, p)) as T }; }, [locale, words]);
  return <Ctx value={value}>{children}</Ctx>;
}
export const useT = () => use(Ctx);
