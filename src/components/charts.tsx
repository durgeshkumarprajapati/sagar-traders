"use client";
import { useState } from "react";
import { useT } from "./i18n";
import { money } from "@/lib/format";

/** A round step for the scale: 1, 2 or 5 times a power of ten. */
const step = (span: number) => { const p = 10 ** Math.floor(Math.log10(span)); return [1, 2, 5, 10].map((m) => m * p).find((s) => span / s <= 3)!; };

/** Columns over time, one measure. Hover, tap or use the arrow keys to read a day. */
export function Columns({ title, points, kind }: { title: string; points: { label: string; value: number }[]; kind: "money" | "count" }) {
  const { t } = useT(), [at, setAt] = useState<number | null>(null);
  const show = (v: number) => (kind === "money" ? money(v) : String(v)), unit = kind === "money" ? 100 : 1;
  const top = Math.max(0, ...points.map((p) => p.value)) / unit, low = Math.min(0, ...points.map((p) => p.value)) / unit;
  const s = Math.max(step(Math.max(top - low, 1)), kind === "count" ? 1 : 0), hi = Math.max(Math.ceil(top / s) * s, s), lo = Math.floor(low / s) * s, span = hi - lo;
  const ticks = Array.from({ length: Math.round(span / s) + 1 }, (_, i) => hi - i * s), y = (v: number) => ((hi - v) / span) * 100;
  const n = points.length, marks = [...new Set([0, Math.floor((n - 1) / 2), n - 1])], p = at === null ? null : points[at];
  const move = (d: number) => setAt((i) => Math.min(n - 1, Math.max(0, (i ?? (d > 0 ? -1 : n)) + d)));
  return (
    <figure className="panel min-w-0">
      <figcaption className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4"><h3>{title}</h3><span className="num font-semibold" aria-live="polite">{p ? `${p.label}: ${show(p.value)}` : t("tap_chart")}</span></figcaption>
      <div className="flex gap-2">
        <div className="num relative h-52 w-14 shrink-0 text-right text-[.95rem] leading-none">{ticks.map((v) => <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(v)}%` }}>{kind === "money" ? money(v * 100) : v}</span>)}</div>
        <div className="min-w-0 flex-1">
          <div tabIndex={0} role="img" aria-label={`${title}. ${t("chart_keys")}`} className="relative h-52" onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null); }} onBlur={() => setAt(null)}
            onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); move(e.key === "ArrowRight" ? 1 : -1); } }}>
            {ticks.map((v) => <span key={v} className={`absolute inset-x-0 h-px ${v === 0 ? "bg-white" : "bg-line/50"}`} style={{ top: `${y(v)}%` }} />)}
            <div className="absolute inset-0 flex">{points.map((q, i) => { const v = q.value / unit, a = y(Math.max(v, 0)), b = y(Math.min(v, 0)); return (
              <div key={i} className={`relative min-w-0 flex-1 ${at === i ? "bg-white/15" : ""}`} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
                <span className={`absolute left-1/2 w-[calc(100%-2px)] max-w-6 -translate-x-1/2 bg-mark ${v >= 0 ? "rounded-t-[4px]" : "rounded-b-[4px]"}`} style={{ top: `${a}%`, height: `${b - a}%`, minHeight: v ? 2 : 0 }} /></div>); })}</div>
          </div>
          <div className="num mt-2 flex justify-between gap-1.5 text-[clamp(.75rem,3.6vw,.95rem)] leading-tight">{marks.map((i) => <span key={i}>{points[i]?.label}</span>)}</div>
        </div>
      </div>
    </figure>
  );
}
