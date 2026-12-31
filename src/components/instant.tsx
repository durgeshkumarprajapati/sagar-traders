"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

/** Follows filters, tabs, page numbers and searches that stay on this page: shows `wait` the moment one is used, without loading the whole page again. */
export function Results({ wait, children }: { wait: React.ReactNode; children: React.ReactNode }) {
  const router = useRouter(), [busy, start] = useTransition();
  useEffect(() => {
    const go = (url: URL, e: Event) => {
      if (url.origin !== location.origin || url.pathname !== location.pathname || url.hash) return;
      e.preventDefault();
      start(() => router.push(url.pathname + url.search));
    };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === "_blank" || a.hasAttribute("download")) return;
      go(new URL(a.href), e);
    };
    const submit = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement;
      if (e.defaultPrevented || f.method !== "get" || f.noValidate) return; // forms that save something are left alone
      const url = new URL(f.getAttribute("action") || location.pathname, location.href), q = new URLSearchParams();
      new FormData(f, e.submitter).forEach((v, k) => { if (typeof v === "string") q.append(k, v); });
      url.search = q.toString();
      go(url, e);
    };
    document.addEventListener("click", click, true);
    document.addEventListener("submit", submit, true);
    return () => { document.removeEventListener("click", click, true); document.removeEventListener("submit", submit, true); };
  }, [router]);
  // The old results stay on the page, only hidden. Taking them out while someone presses Back broke the page.
  return <>{busy && wait}<div hidden={busy}>{children}</div></>;
}

/** A thin line at the top from the tap until the next page shows, for when the network is slow. */
export function TopLine() {
  const here = usePathname() + "?" + useSearchParams(), [from, setFrom] = useState<string | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === "_blank" || a.hasAttribute("download")) return;
      const u = new URL(a.href);
      if (u.origin !== location.origin || u.pathname.startsWith("/api/") || u.pathname + u.search === location.pathname + location.search || u.hash) return;
      clearTimeout(timer.current);
      setFrom(here); timer.current = setTimeout(() => setFrom(null), 15000);
    };
    document.addEventListener("click", click, true);
    return () => { document.removeEventListener("click", click, true); clearTimeout(timer.current); };
  }, [here]);
  return from === here ? <div className="top-line print:hidden" aria-hidden="true" /> : null;
}
