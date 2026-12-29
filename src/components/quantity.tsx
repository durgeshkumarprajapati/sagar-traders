"use client";
import { useState } from "react";
import { useT } from "./i18n";

/** Quantity box that never lets an order go below the supplier's minimum. */
export function Quantity({ value, min, decimal, unit, onChange }: { value: number; min: number; decimal: boolean; unit: string; onChange: (n: number) => void }) {
  const { t } = useT();
  const [draft, setDraft] = useState<string | null>(null);
  const clean = (n: number) => Math.min(1000000, Math.max(min, decimal ? Math.round(n * 100) / 100 : Math.round(n)));
  const step = min >= 100 ? 50 : min >= 10 ? 5 : 1;
  const commit = () => { if (draft !== null) { const n = Number(draft); onChange(clean(Number.isFinite(n) && n > 0 ? n : min)); setDraft(null); } };
  const side = "grid w-11 place-items-center text-2xl font-bold hover:bg-lift disabled:opacity-60";
  return (
    <div className="flex h-[2.875rem] overflow-hidden rounded-md border-[1.5px] border-edge bg-deep">
      <button type="button" className={side} disabled={value <= min} aria-label={t("less")} onClick={() => onChange(clean(value - step))}>−</button>
      <input className="num w-20 bg-transparent text-center font-bold" inputMode={decimal ? "decimal" : "numeric"} aria-label={t("quantity_in", { unit })} value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value.replace(decimal ? /[^\d.]/g : /\D/g, ""))} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }} />
      <button type="button" className={side} aria-label={t("more")} onClick={() => onChange(clean(value + step))}>+</button>
    </div>
  );
}
