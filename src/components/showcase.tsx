"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { cart, useCart } from "./cart-store";
import { useT } from "./i18n";
import { MaterialArt } from "./icons";
import { money } from "@/lib/format";
import { pick, type Key } from "@/lib/i18n";
import type { Slide } from "@/lib/showcase";

const Arrow = ({ back }: { back?: boolean }) => <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={back ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} /></svg>;

/** Products with their supplier, moving by themselves. They wait while a mouse is on them, and a few seconds after a touch, an arrow or a key, then carry on. */
export function Showcase({ slides, signedIn }: { slides: Slide[]; signedIn: boolean }) {
  const { t, l } = useT(), router = useRouter(), lines = useCart(), row = useRef<HTMLUListElement>(null), held = useRef(false), quiet = useRef(0);

  const go = (by: 1 | -1) => {
    const el = row.current, first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    const step = first.offsetWidth + 12, end = el.scrollWidth - el.clientWidth - 4, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const left = by > 0 ? (el.scrollLeft >= end ? 0 : el.scrollLeft + step) : (el.scrollLeft <= 4 ? end + 4 : el.scrollLeft - step);
    el.scrollTo({ left, behavior: still ? "auto" : "smooth" });
  };
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => { if (!held.current && !document.hidden && Date.now() > quiet.current) go(1); }, 3500);
    return () => clearInterval(timer);
  }, []);

  const order = (s: Slide) => {
    if (!lines.some((x) => x.offerId === s.id)) cart.add(s.id, s.min_qty);
    router.push(signedIn ? "/cart" : "/login?next=/cart"); // the cart is kept on the phone, so it is waiting after sign-in
  };

  const wait = () => { quiet.current = Date.now() + 5000; };

  return (
    <section aria-label={t("show_title")} className="min-w-0" onTouchStart={wait} onTouchMove={wait} onKeyDown={wait}>
      <div className="mb-3 flex items-center justify-between gap-3"><h2>{t("show_title")}</h2>
        {slides.length > 1 && <span className="flex shrink-0 gap-1.5">
          <button type="button" className="btn btn-small size-11 p-0" aria-label={t("show_back")} onClick={() => { wait(); go(-1); }}><Arrow back /></button>
          <button type="button" className="btn btn-small size-11 p-0" aria-label={t("show_next")} onClick={() => { wait(); go(1); }}><Arrow /></button></span>}</div>
      <ul ref={row} onPointerEnter={(e) => { held.current = e.pointerType === "mouse"; }} onPointerLeave={() => { held.current = false; }} className="show-row flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1">
        {slides.map((s) => {
          const name = pick(l, s.name_en, s.name_hi), supplier = pick(l, s.supplier_name, s.supplier_name_hi);
          return (
            <li key={s.id} className="flex w-[min(17rem,78%)] shrink-0 snap-start flex-col overflow-hidden rounded-md bg-board">
              <Link href={`/material/${s.material_id}`} className="block flex-1 hover:bg-lift">
                <MaterialArt slug={s.category_slug} src={s.image_url} className="aspect-[4/3] w-full rounded-none" />
                <span className="block px-3.5 pt-3"><b className="block text-lg leading-tight">{name}</b><span className="mt-1 block leading-snug">{t("show_by", { name: supplier })}{s.review_count > 0 && <span className="num"> ★ {s.rating.toFixed(1)}</span>}</span></span>
              </Link>
              <div className="px-3.5 pt-2 pb-3.5"><p className="mb-2.5"><span className="rate text-3xl leading-none">{money(s.sell_price)}</span> {t("per_unit", { unit: t(`u_${s.unit}` as Key) })}</p>
                <button type="button" className="btn btn-main w-full" aria-label={t("show_order_name", { name, supplier })} onClick={() => order(s)}>{t("show_order")}</button></div>
            </li>);
        })}
      </ul>
    </section>
  );
}
