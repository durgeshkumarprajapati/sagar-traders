"use client";
import { useEffect, useEffectEvent, useRef, type PointerEvent } from "react";

/** A sideways row that moves by itself and starts again after the last one. When the row holds a second copy of its count items, it goes round without sliding back. It waits while a mouse is on it, and a few seconds after a touch, an arrow or a key. */
export function useMovingRow(every: number, count = 0) {
  const row = useRef<HTMLUListElement>(null), held = useRef(false), quiet = useRef(0);

  const go = (by: 1 | -1) => {
    const el = row.current, first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    const step = first.offsetWidth + 12, end = el.scrollWidth - el.clientWidth - 4, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const again = count ? (el.children[count] as HTMLElement | undefined) : undefined;
    if (again) {
      // The copy looks the same as the original, so stepping back by one whole round cannot be seen.
      const round = again.offsetLeft - first.offsetLeft;
      if (by > 0 && el.scrollLeft >= round - 4) el.scrollTo({ left: el.scrollLeft - round, behavior: "instant" });
      if (by < 0 && el.scrollLeft <= 4) el.scrollTo({ left: el.scrollLeft + round, behavior: "instant" });
      el.scrollTo({ left: el.scrollLeft + by * step, behavior: still ? "instant" : "smooth" });
      return;
    }
    const left = by > 0 ? (el.scrollLeft >= end ? 0 : el.scrollLeft + step) : (el.scrollLeft <= 4 ? end + 4 : el.scrollLeft - step);
    el.scrollTo({ left, behavior: still ? "auto" : "smooth" });
  };
  const next = useEffectEvent(() => { if (!held.current && !document.hidden && Date.now() > quiet.current) go(1); });
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => next(), every);
    return () => clearInterval(timer);
  }, [every]);

  const wait = () => { quiet.current = Date.now() + 5000; };
  const hold = { onPointerEnter: (e: PointerEvent) => { held.current = e.pointerType === "mouse"; }, onPointerLeave: () => { held.current = false; } };
  return { row, go, wait, hold };
}
