import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import "./globals.css";
import { I18n } from "@/components/i18n";
import { Toasts } from "@/components/toast";
import { BottomNav, Brand, Header } from "@/components/shell";
import { TopLine } from "@/components/instant";
import { InstallBanner, RegisterWorker } from "@/components/pwa";
import { ReadOpened } from "./notifications/mark";
import { getProfile } from "@/lib/auth";
import { liveDeals } from "@/lib/deals";
import { env } from "@/lib/env";
import { enWords } from "@/i18n/client-en";
import { hiWords } from "@/i18n/client-hi";
import { getT, isDark } from "@/lib/locale";
import { countUnread } from "@/lib/notify";
import { BAR } from "@/lib/theme";
import { getSettings } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return {
    metadataBase: new URL(env.appUrl),
    title: { default: t("meta_title"), template: "%s | Sagar Traders" }, description: t("meta_desc"),
    applicationName: "Sagar Traders", appleWebApp: { capable: true, title: "Sagar Traders", statusBarStyle: "black-translucent" },
    formatDetection: { telephone: false }, openGraph: { title: t("meta_title"), description: t("meta_desc"), type: "website", images: ["/icons/icon-512.png"] },
  };
}
/** Rates, language and sign-in differ per visitor, so every page is built when it is opened, never during deployment. */
export const dynamic = "force-dynamic";
export async function generateViewport(): Promise<Viewport> {
  return { themeColor: (await isDark()) ? BAR.dark : BAR.green, width: "device-width", initialScale: 1, viewportFit: "cover" };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [{ l, t }, profile, s, dark] = await Promise.all([getT(), getProfile(), getSettings(), isDark()]);
  const unread = profile ? countUnread(profile.id).catch(() => 0) : Promise.resolve(0); // not waited for: the bell fills in when it is ready
  const admin = profile?.role === "admin", supplier = profile?.role === "supplier";
  return (
    <html lang={l === "hi" ? "hi" : "en-IN"} data-theme={dark ? "dark" : "green"}>
      <head><link rel="preload" as="font" type="font/woff2" href="/fonts/anek-latin-1.woff2" crossOrigin="anonymous" />{l === "hi" && <><link rel="preload" as="font" type="font/woff2" href="/fonts/anek-hindi-1.woff2" crossOrigin="anonymous" /><link rel="preload" as="font" type="font/woff2" href="/fonts/anek-hindi-bold-1.woff2" crossOrigin="anonymous" /></>}</head>
      <body className="flex flex-col">
        <I18n locale={l} words={l === "hi" ? hiWords : enWords}>
          <Toasts>
            <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-deep focus:p-3">{t("skip")}</a>
            <Header dark={dark} name={s.business_name} role={profile?.role ?? null} unread={unread} />
            <Suspense><TopLine /></Suspense>
            <InstallBanner />
            <main id="main" className={"min-w-0 flex-1"}>{children}</main>
            {!admin && (
              <footer className="mt-10 bg-board pb-20 md:pb-0 print:hidden">
                <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 md:grid-cols-[1.4fr_1fr_1fr]">
                  <div><Brand name={s.business_name} /><p className="mt-2 max-w-prose">{t("footer_line")}</p>
                    {s.phone && <p className="num mt-2"><a className="link inline-block py-2" href={`tel:+91${s.phone}`}>+91 {s.phone}</a></p>}</div>
                  <nav className="flex flex-col items-start" aria-label={s.business_name}>
                    <Link className="link py-2" href="/about">{t("nav_about")}</Link><Link className="link py-2" href={supplier ? "/supplier/rates" : "/search"}>{t("nav_materials")}</Link>{!supplier && <Link className="link py-2" href="/calculator">{t("calc_title")}</Link>}<Link className="link py-2" href="/legal/terms">{t("legal_terms")}</Link>
                  </nav>
                  <nav className="flex flex-col items-start" aria-label={t("policies")}>
                    <Link className="link py-2" href="/legal/refunds">{t("legal_refunds")}</Link><Link className="link py-2" href="/legal/delivery">{t("legal_delivery")}</Link>{!supplier && liveDeals(s, t).length > 0 && <Link className="link py-2" href="/legal/offers">{t("legal_offers")}</Link>}<Link className="link py-2" href="/legal/privacy">{t("legal_privacy")}</Link>
                  </nav>
                </div>
              </footer>
            )}
            <BottomNav role={profile?.role ?? null} />
            <RegisterWorker />
            {profile && <Suspense><ReadOpened /></Suspense>}
          </Toasts>
        </I18n>
      </body>
    </html>
  );
}
