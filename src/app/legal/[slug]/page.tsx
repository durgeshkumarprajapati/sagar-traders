import { notFound } from "next/navigation";
import { Page } from "@/components/ui";
import { legal, type LegalSlug } from "@/i18n/legal";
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
  const p = { name: s.business_name, percent: s.cod_min_percent, phone: s.phone ? `+91 ${s.phone}` : t("on_about_page") };
  return <Page title={t(`legal_${slug}` as Key)} wide={false}><div className="space-y-6">{legal[slug as LegalSlug][l].map(([h, body]) => <section key={h}><h2>{h}</h2><p className="mt-1.5 max-w-prose whitespace-pre-line">{fill(body, p)}</p></section>)}</div></Page>;
}
