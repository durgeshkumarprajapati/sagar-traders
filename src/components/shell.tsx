"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, use, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { setLanguage } from "@/app/actions/auth";
import { useT } from "./i18n";
import { useCart } from "./cart-store";
import { BellIcon, CartIcon, ChartIcon, CloseIcon, HomeIcon, LOGO, MenuIcon, MoonIcon, OrdersIcon, RupeeIcon, SunIcon, TagIcon, UserIcon } from "./icons";
import { BAR } from "@/lib/theme";
import type { Role } from "@/lib/types";
import type { Key } from "@/lib/i18n";

export function Brand({ name }: { name: string }) {
  return (
    <Link href="/" className="flex min-w-0 items-center gap-2.5">
      <svg viewBox="0 0 24 24" className="size-10 shrink-0 min-[375px]:size-11 lg:size-13" fill="#fff" aria-hidden="true"><path d={LOGO} transform="scale(.92) translate(1 0)" /></svg>
      <span className="truncate pt-1 text-[clamp(1.2rem,calc(13vw-1.35rem),2.1rem)] leading-none font-bold [font-stretch:80%] lg:text-[2.4rem]">{name}</span>
    </Link>
  );
}

function LangSwitch() {
  const { l, t } = useT(), router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label={t("switch_language")} lang={l === "hi" ? "en" : "hi"} className="btn btn-small px-2 min-[390px]:px-2.5 sm:px-3"
      onClick={() => start(async () => { await setLanguage(l === "hi" ? "en" : "hi"); router.refresh(); })}>
      {l === "hi" ? <><span className="max-[399px]:hidden">English</span><span className="min-[400px]:hidden">EN</span></> : <span className="hi-word">हिंदी</span>}
    </button>
  );
}

const themeChanged = (f: () => void) => { window.addEventListener("theme-changed", f); return () => window.removeEventListener("theme-changed", f); };
/** Green or dark. Changes at once, and this device remembers it for a year. */
function ThemeSwitch({ dark: first }: { dark: boolean }) {
  const { t } = useT(), dark = useSyncExternalStore(themeChanged, () => document.documentElement.dataset.theme === "dark", () => first);
  const change = () => {
    const next = dark ? "green" : "dark";
    document.documentElement.dataset.theme = next;
    document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR[next]);
    window.dispatchEvent(new Event("theme-changed"));
  };
  return <button type="button" onClick={change} aria-label={t(dark ? "theme_green" : "theme_dark")} title={t(dark ? "theme_green" : "theme_dark")} className="grid h-11 w-9 shrink-0 place-items-center rounded-md hover:bg-lift min-[390px]:w-11">{dark ? <SunIcon /> : <MoonIcon />}</button>;
}

const TABS: Record<"admin" | "supplier", [string, Key][]> = {
  // The first eight are used every day and stay in one row on a computer. The rest go under "More".
  admin: [["/admin", "nav_today"], ["/admin/dashboard", "nav_dashboard"], ["/admin/orders", "nav_orders"], ["/admin/settlements", "nav_settle"], ["/admin/reports", "nav_reports"], ["/admin/requests", "nav_requests"], ["/admin/bulk", "nav_bulk"], ["/admin/problems", "nav_problems"],
    ["/admin/suppliers", "nav_suppliers"], ["/admin/materials", "nav_materials"], ["/admin/areas", "nav_areas"], ["/admin/customers", "nav_customers"], ["/admin/reviews", "nav_reviews"], ["/admin/searches", "nav_searches"], ["/admin/offers", "nav_offers"], ["/admin/settings", "nav_settings"]],
  supplier: [["/supplier", "nav_orders"], ["/supplier/dashboard", "nav_dashboard"], ["/supplier/rates", "nav_rates"], ["/supplier/bulk", "nav_bulk"], ["/supplier/payouts", "nav_payouts"], ["/about", "nav_about"]],
};

const ROW = 8;
const TAB = "rounded-t-md px-2.5 pt-2 pb-2.5 font-semibold whitespace-nowrap hover:bg-lift aria-[current]:bg-field";
/** The admin pages that are opened less often. Closes on a choice, a click elsewhere, or Escape. */
function MoreTabs({ on }: { on: (h: string) => boolean }) {
  const { t } = useT(), [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), list = TABS.admin.slice(ROW), here = list.find(([h]) => on(h));
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", away); document.addEventListener("focusin", away); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("focusin", away); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" aria-expanded={open} aria-current={here ? "true" : undefined} onClick={() => setOpen(!open)} className={`${TAB} flex items-center gap-1.5`}>{here ? t(here[1]) : t("nav_more")}
        <svg viewBox="0 0 12 8" className={`-mt-1 w-3 ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1.5 1.5 6 6l4.5-4.5" /></svg></button>
      {open && <ul className="absolute top-full right-0 z-50 min-w-48 rounded-b-md border border-line bg-deep p-1.5 shadow-lg">{list.map(([h, k]) => <li key={h}><Link href={h} aria-current={on(h) ? "page" : undefined} onClick={() => setOpen(false)} className="block rounded-md px-3 pt-2.5 pb-2 font-semibold whitespace-nowrap hover:bg-lift aria-[current]:bg-lift">{t(k)}</Link></li>)}</ul>}
    </div>
  );
}

/** The bell. Its number follows every page change, every new push, and every notification that is opened. */
function Bell({ count }: { count: Promise<number> }) {
  const { t } = useT(), path = usePathname(), unread = use(count);
  const [live, setLive] = useState<{ was: number; n: number } | null>(null);
  useEffect(() => {
    let on = true;
    const go = () => { if (document.visibilityState === "visible") fetch("/api/unread").then((r) => r.json()).then((d) => { if (on && typeof d.n === "number") setLive({ was: unread, n: d.n }); }).catch(() => {}); };
    go();
    window.addEventListener("unread-changed", go);
    document.addEventListener("visibilitychange", go);
    navigator.serviceWorker?.addEventListener("message", go);
    return () => { on = false; window.removeEventListener("unread-changed", go); document.removeEventListener("visibilitychange", go); navigator.serviceWorker?.removeEventListener("message", go); };
  }, [path, unread]);
  const n = live && live.was === unread ? live.n : unread;
  return (
    <Link href="/notifications" className="relative grid h-11 w-10 place-items-center rounded-md hover:bg-lift min-[390px]:w-11" aria-label={n ? t("bell_unread", { n }) : t("notifications")}>
      <BellIcon />{n > 0 && <span className="num absolute top-0 right-0 rounded-full border-2 border-white bg-lift px-1.5 text-sm leading-5 font-bold">{n > 99 ? "99+" : n}</span>}
    </Link>
  );
}

/** Every admin page in a side panel, for phones and tablets. */
function SideMenu({ name, dark, on }: { name: string; dark: boolean; on: (h: string) => boolean }) {
  const { t } = useT(), menu = useRef<HTMLDialogElement>(null), [open, setOpen] = useState(false);
  const row = "flex min-h-12 items-center rounded-md px-3 pt-1 text-lg font-semibold hover:bg-lift aria-[current]:bg-lift";
  return (
    <>
      <button type="button" className="-ml-2 grid size-11 shrink-0 place-items-center rounded-md hover:bg-lift lg:hidden" aria-label={t("menu")} aria-haspopup="dialog" aria-expanded={open} onClick={() => { menu.current?.showModal(); setOpen(true); }}><MenuIcon className="size-7" /></button>
      <dialog ref={menu} aria-label={t("main_menu")} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).closest("a")) e.currentTarget.close(); }}
        className="side-menu m-0 h-dvh max-h-none w-[min(20rem,86vw)] max-w-none overflow-y-auto overscroll-contain bg-deep p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <div className="flex min-h-full flex-col p-3">
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-line pb-3 pl-1"><Brand name={name} /><button type="button" className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-lift" aria-label={t("close")} onClick={() => menu.current?.close()}><CloseIcon className="size-7" /></button></div>
          <nav aria-label={t("main_menu")}>{TABS.admin.map(([h, k]) => <Link key={h} href={h} aria-current={on(h) ? "page" : undefined} className={row}>{t(k)}</Link>)}</nav>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-line pt-2"><Link href="/account" aria-current={on("/account") ? "page" : undefined} className={`${row} flex-1`}>{t("nav_account")}</Link><ThemeSwitch dark={dark} /><LangSwitch /></div>
        </div>
      </dialog>
    </>
  );
}

export function Header({ name, role, unread, dark }: { dark: boolean; name: string; role: Role | null; unread: Promise<number> }) {
  const { t } = useT(), path = usePathname(), n = useCart().length;
  const staff = role === "admin" || role === "supplier";
  const on = (h: string) => (h === "/" || h === "/admin" || h === "/supplier" ? path === h || (h === "/supplier" && path.startsWith("/supplier/orders")) : path.startsWith(h));
  const customerNav: [string, Key][] = [["/search", "nav_materials"], ["/orders", "nav_my_orders"], ["/about", "nav_about"]];
  return (
    <header className="sticky top-0 z-40 bg-deep pt-[env(safe-area-inset-top)] print:hidden">
      <div className="mx-auto flex h-18 max-w-6xl items-center gap-2 px-4 lg:h-22">
        {role === "admin" && <SideMenu name={name} dark={dark} on={on} />}
        <Brand name={name} />
        {!staff && <nav className="ml-3 hidden gap-4 md:flex lg:ml-8 lg:gap-6" aria-label={t("main_menu")}>
          {customerNav.map(([h, k]) => <Link key={h} href={h} aria-current={on(h) ? "page" : undefined} className="py-2 font-semibold underline-offset-8 hover:underline aria-[current]:underline aria-[current]:decoration-2">{t(k)}</Link>)}
        </nav>}
        <div className="ml-auto flex shrink-0 items-center gap-0.5 min-[390px]:gap-1">
          <span className={role === "admin" ? "hidden items-center gap-1 lg:flex" : "flex items-center gap-0.5 min-[390px]:gap-1"}><ThemeSwitch dark={dark} /><LangSwitch /></span>
          {role && <Suspense fallback={<span className="grid h-11 w-10 place-items-center min-[390px]:w-11"><BellIcon /></span>}><Bell count={unread} /></Suspense>}
          {!staff && <Link href="/cart" className="relative hidden size-11 place-items-center rounded-md hover:bg-lift md:grid" aria-label={t("cart_count", { n })}>
            <CartIcon />{n > 0 && <span className="num absolute top-0 right-0 rounded-full border-2 border-white bg-lift px-1.5 text-sm leading-5 font-bold">{n}</span>}
          </Link>}
          <Link href={role ? "/account" : "/login"} className={`${role === "admin" ? "hidden lg:grid" : "hidden md:grid"} h-11 min-w-11 place-items-center rounded-md px-2 font-semibold hover:bg-lift`} aria-label={role ? t("nav_account") : undefined}>{role ? <UserIcon /> : t("sign_in")}</Link>
        </div>
      </div>
      {staff && <nav className={`mx-auto hidden max-w-6xl flex-wrap gap-x-1 px-3 ${role === "admin" ? "lg:flex" : "md:flex"}`} aria-label={t("main_menu")}>
        {TABS[role].slice(0, role === "admin" ? ROW : undefined).map(([h, k]) => <Link key={h} href={h} aria-current={on(h) ? "page" : undefined} className={TAB}>{t(k)}</Link>)}
        {role === "admin" && <MoreTabs on={on} />}
      </nav>}
    </header>
  );
}

type Item = [href: string, label: Key, icon: typeof HomeIcon];
const BOTTOM: Record<"customer" | "supplier", Item[]> = {
  customer: [["/", "nav_home", HomeIcon], ["/cart", "nav_cart", CartIcon], ["/orders", "nav_orders", OrdersIcon], ["/account", "nav_account", UserIcon]],
  supplier: [["/supplier", "nav_orders", OrdersIcon], ["/supplier/rates", "nav_rates", TagIcon], ["/supplier/dashboard", "nav_dashboard", ChartIcon], ["/supplier/payouts", "nav_payouts", RupeeIcon], ["/account", "nav_account", UserIcon]],
};

/** Phone menu for clients and suppliers. The admin has a side menu instead. */
export function BottomNav({ role }: { role: Role | null }) {
  const { t } = useT(), path = usePathname(), n = useCart().length;
  if (role === "admin") return null;
  const items = BOTTOM[role ?? "customer"], on = (h: string) => (["/", "/admin", "/supplier"].includes(h) ? path === h || (h === "/supplier" && path.startsWith("/supplier/orders")) : path.startsWith(h));
  const cell = "relative flex min-w-0 flex-col items-center gap-0.5 px-0.5 pt-2 pb-1.5 text-center text-[clamp(.74rem,3.6vw,.9rem)] leading-tight font-semibold aria-[current]:bg-lift";
  return (
      <nav className="fixed inset-x-0 bottom-0 z-40 grid auto-cols-fr grid-flow-col border-t border-line bg-deep pb-[env(safe-area-inset-bottom)] md:hidden print:hidden" aria-label={t("main_menu")}>
        {items.map(([h, k, Icon]) => (
          <Link key={h} href={h === "/account" && !role ? "/login" : h} aria-current={on(h) || (h === "/account" && path === "/login") ? "page" : undefined} className={cell}>
            <Icon /><span className="-mt-1.5 max-w-full truncate pt-1.5">{t(k)}</span>{h === "/cart" && n > 0 && <span className="num absolute top-1 left-1/2 ml-1.5 rounded-full border-2 border-white bg-lift px-1.5 text-xs leading-4 font-bold">{n}</span>}
          </Link>
        ))}
      </nav>
  );
}

/** Keeps order screens current: refreshes on a push, when the app comes back into view, every 30 seconds, and at once if the page was shown from memory. */
export function Refresher({ madeAt }: { madeAt: number }) {
  const router = useRouter(), made = useRef(madeAt);
  useEffect(() => { if (Date.now() - made.current > 5000) router.refresh(); }, [router]);
  useEffect(() => {
    const go = () => { if (document.visibilityState === "visible" && navigator.onLine) router.refresh(); };
    const timer = setInterval(go, 30000);
    document.addEventListener("visibilitychange", go);
    navigator.serviceWorker?.addEventListener("message", go);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", go); navigator.serviceWorker?.removeEventListener("message", go); };
  }, [router]);
  return null;
}
