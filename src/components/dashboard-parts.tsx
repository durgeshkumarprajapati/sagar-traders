import Link from "next/link";
import type { T } from "@/lib/i18n";

/** Change against the same number of days just before. Arrow and words, never colour alone. */
export function Change({ now, before, t }: { now: number; before: number | null; t: T }) {
  if (before === null) return null;
  if (now === before) return <span className="block">{t("same_as_before")}</span>;
  const pct = before > 0 ? Math.round((Math.abs(now - before) / before) * 100) : null;
  return <span className="num block whitespace-normal">{now > before ? "▲" : "▼"} {pct === null ? t(now > before ? "more_than_before" : "less_than_before") : t(now > before ? "up_by" : "down_by", { p: pct })}</span>;
}
export const Tile = ({ k, v, children }: { k: string; v: string | number; children?: React.ReactNode }) => <div className="panel min-w-0"><dt>{k}</dt><dd><span className="rate block text-[clamp(1.1rem,5vw,1.5rem)] leading-tight sm:text-3xl">{v}</span>{children}</dd></div>;

/** Bars in one colour, longest first, with the value written beside each. */
export function Bars({ title, rows, empty }: { title: string; rows: { key: string; label: string; note?: string; value: number; text: string; href?: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="panel mb-4 min-w-0 break-inside-avoid"><h3 className="mb-3">{title}</h3>
      {rows.some((r) => r.value > 0) ? <ul className="space-y-3">{rows.map((r) => (
        <li key={r.key}><div className="flex items-baseline justify-between gap-3"><span className="min-w-0 break-words">{r.href ? <Link className="link font-semibold" href={r.href}>{r.label}</Link> : <b className="font-semibold">{r.label}</b>}{r.note && <span className="block text-[1rem]">{r.note}</span>}</span><span className="rate">{r.text}</span></div>
          <div className="mt-1 h-2.5 rounded-r-[4px] bg-deep" aria-hidden="true"><div className="h-full rounded-r-[4px] bg-mark" style={{ width: `${(Math.max(r.value, 0) / max) * 100}%` }} /></div></li>
      ))}</ul> : <p>{empty}</p>}
    </section>
  );
}
