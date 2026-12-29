"use client";
import { useState } from "react";
import { useT } from "./i18n";
import { FieldError } from "./form";
import { Star } from "./icons";
import type { Key } from "@/lib/i18n";
export function RatingInput() {
  const { t } = useT(), [v, set] = useState(0);
  return (
    <fieldset className="min-w-0"><legend className="font-semibold">{t("f_rating")}</legend>
      <div className="mt-1 flex flex-wrap items-center sm:gap-1">
        {[1, 2, 3, 4, 5].map((n) => <label key={n} className="rounded-md p-0.5 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-white"><input type="radio" name="rating" value={n} checked={v === n} onChange={() => set(n)} className="sr-only" aria-label={t("stars_of_five", { n })} /><Star on={n <= v} className="size-10" /></label>)}
        {v > 0 && <b className="ml-2">{t(`rate_${v}` as Key)}</b>}
      </div>
      <FieldError name="rating" />
    </fieldset>
  );
}
