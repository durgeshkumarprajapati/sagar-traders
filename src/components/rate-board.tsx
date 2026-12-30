import Link from "next/link";
import { MaterialArt } from "./icons";
import { money } from "@/lib/format";
import { pick, type Key, type T } from "@/lib/i18n";
import type { Locale, MaterialHit } from "@/lib/types";

/** The painted rate board from a building-material shop: name on the left, rate on the right. */
export function RateBoard({ hits, t, l }: { hits: MaterialHit[]; t: T; l: Locale }) {
  return (
    <ul className="rows rounded-md border-2 border-white bg-board">
      {hits.map((m) => (
        <li key={m.id}>
          <Link href={`/material/${m.id}`} className="flex items-center gap-3 px-3 py-3 hover:bg-lift sm:gap-4 sm:px-5">
            <MaterialArt slug={m.category_slug} src={m.image_url} className="size-12 sm:size-14" />
            <span className="min-w-0 flex-1"><b className="block text-lg leading-tight">{pick(l, m.name_en, m.name_hi)}</b><span>{m.in_stock === false ? t("stock_ask") : t(m.supplier_count === 1 ? "one_supplier" : "n_suppliers", { n: m.supplier_count })}</span></span>
            {m.in_stock === false ? <span className="tag tag-quiet shrink-0">{t("out_of_stock")}</span> : <span className="max-w-[6.5rem] shrink-0 text-right sm:max-w-none"><span className="rate block text-2xl leading-tight sm:text-3xl">{money(m.min_price)}</span><span className="block text-[1rem] leading-tight">{t(m.supplier_count > 1 ? "per_unit_from" : "per_unit", { unit: t(`u_${m.unit}` as Key) })}</span></span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
