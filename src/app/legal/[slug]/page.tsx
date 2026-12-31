import { notFound } from "next/navigation";
import { Empty, Page } from "@/components/ui";
import { legal, type LegalSlug } from "@/i18n/legal";
import { liveDeals } from "@/lib/deals";
import { dateOnly } from "@/lib/format";
import { fill, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { getSettings } from "@/lib/settings";

export async function generateMetadata({ params }: PageProps<"/legal/[slug]">) {
  const { slug } = await params, { t } = await getT();
  return { title: slug in legal ? t(`legal_${slug}` as Key) : undefined };
}
export default async function Legal({ params }: PageProps<"/legal/[slug]">) {
  const { slug } = await params;
  if (!Object.hasOwn(legal, slug)) notFound();
  const [{ t, l }, s] = await Promise.all([getT(), getSettings()]);
  const p = { name: s.business_name, percent: s.cod_min_percent, phone: s.phone ? `+91 ${s.phone}` : t("on_about_page"), until: s.offers_until ? t("deals_until", { d: dateOnly(s.offers_until, l) }) : "" };
  const deals = slug === "offers" ? liveDeals(s, t) : [];
  if (slug === "offers" && !deals.length) return <Page title={t("legal_offers")} wide={false}><Empty text={t("deals_none")} /></Page>;
  return <Page title={t(`legal_${slug}` as Key)} wide={false}><div className="space-y-6">{deals.length > 0 && <><ul className="space-y-3">{deals.map((d) => <li key={d.code} className="panel"><h2>{d.title}</h2><p className="mt-1 max-w-prose">{d.text}</p></li>)}</ul><h2 className="border-t border-line pt-6 text-2xl">{t("deals_terms")}</h2></>}{legal[slug as LegalSlug][l].map(([h, body]) => <section key={h}><h2>{h}</h2><p className="mt-1.5 max-w-prose whitespace-pre-line">{fill(body, p).trim()}</p></section>)}</div></Page>;
}
