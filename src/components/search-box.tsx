import Form from "next/form";
import { SearchIcon } from "./icons";
import { VoiceSearch } from "./voice-search";
import type { T } from "@/lib/i18n";
export function SearchBox({ t, q = "", c = "", voice = false }: { t: T; q?: string; c?: string; voice?: boolean }) {
  return (
    <Form action="/search" role="search" className="flex gap-2">
      {c && <input type="hidden" name="c" value={c} />}
      <div className="relative min-w-0 flex-1"><label><span className="sr-only">{t("search_label")}</span><SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-6 -translate-y-1/2" />
        <input className={`input h-14 border-2 border-white pl-12 text-lg [&::-webkit-search-cancel-button]:hidden ${voice ? "pr-14" : ""}`} type="search" name="q" defaultValue={q} placeholder={t("search_hint")} enterKeyHint="search" autoComplete="off" maxLength={80} /></label>
        {voice && <VoiceSearch category={c} />}</div>
      <button type="submit" className="btn btn-main h-14">{t("search")}</button>
    </Form>
  );
}
