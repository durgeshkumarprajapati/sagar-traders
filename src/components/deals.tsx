"use client";
import Link from "next/link";
import { useT } from "@/components/i18n";
import { Arrow } from "@/components/showcase";
import { useMovingRow } from "@/components/use-moving-row";
import type { liveDeals } from "@/lib/deals";

/** The running offers as coupons that move by themselves. The next one always shows at the edge, so people see there are more. */
export function Deals({ deals }: { deals: ReturnType<typeof liveDeals> }) {
  const { t } = useT(), many = deals.length > 1, { row, go, wait, hold } = useMovingRow(5000, many ? deals.length : 0), before = t("tick_before");
  return (
    <section aria-label={t("deals_title")} onTouchStart={wait} onTouchMove={wait} onKeyDown={wait} className="-mx-4 min-w-0 bg-deep py-5 sm:mx-0 sm:rounded-md lg:col-span-2 lg:row-start-2 lg:py-6">
      <div className="flex items-center justify-between gap-x-4 px-4 sm:px-6"><h2 className="text-[1.75rem] lg:text-[2rem]">{t("deals_title")}</h2>
        {many && <span className="flex shrink-0 gap-1.5">
          <button type="button" className="btn btn-small size-11 p-0" aria-label={t("deals_back")} onClick={() => { wait(); go(-1); }}><Arrow back /></button>
          <button type="button" className="btn btn-small size-11 p-0" aria-label={t("deals_next")} onClick={() => { wait(); go(1); }}><Arrow /></button></span>}</div>
      <ul ref={row} {...hold} className="ticket-row mt-3 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 py-1 sm:scroll-px-6 sm:px-6">
        {(many ? [...deals, ...deals] : deals).map((d, i) => (
          <li key={i} aria-hidden={i >= deals.length || undefined} className={`shrink-0 snap-start ${many ? "w-[90%] sm:w-[66%]" : "w-full"}`}>
            <Link href="/search" tabIndex={i >= deals.length ? -1 : undefined} className="block h-full rounded-[10px]"><div className="ticket h-full">
              <span className="flex flex-col items-center justify-center py-4 text-center leading-tight font-semibold lg:py-6 lg:text-lg">{before.trim() && <span>{before}</span>}<b className={`rate my-1 leading-none [font-stretch:88%] ${d.amount.length > 6 ? "text-[1.9rem] lg:text-[2.75rem]" : "text-[2.5rem] lg:text-[3.5rem]"}`}>{d.amount}</b><span>{t("tick_after")}</span></span>
              <span className="flex flex-col justify-center px-4 lg:px-7"><b className="block text-xl leading-tight [font-stretch:88%] lg:text-[1.75rem]">{d.when}</b><span className="mt-1 leading-snug lg:mt-2 lg:text-lg">{d.what}</span></span>
            </div></Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 px-4 sm:px-6">{t("deals_exact")} <Link href="/legal/offers" className="link inline-block py-1 font-semibold">{t("deals_see_terms")}</Link></p>
    </section>
  );
}
