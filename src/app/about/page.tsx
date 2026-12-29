import { VisitingCard } from "@/components/visiting-card";
import { Notice, Page } from "@/components/ui";
import { env } from "@/lib/env";
import { getT } from "@/lib/locale";
import { getPincodes, getSettings } from "@/lib/settings";
import { pick } from "@/lib/i18n";
import { waLink } from "@/lib/format";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_about") });
export default async function About() {
  const [{ t, l }, s, pins] = await Promise.all([getT(), getSettings(), getPincodes()]);
  const address = pick(l, s.address_en, s.address_hi), hours = pick(l, s.hours_en, s.hours_hi);
  const site = new URL(env.appUrl).host, website = site.startsWith("localhost") ? "" : site;
  const map = s.map_url || (s.address_en && `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.business_name}, ${s.address_en}`)}`);
  const rows: [string, React.ReactNode][] = [
    [t("f_business"), s.business_name], [t("f_owner"), s.owner_name], [t("location"), address], [t("f_phone"), s.phone && <a className="link num" href={`tel:+91${s.phone}`}>+91 {s.phone}</a>],
    [t("f_email"), s.email && <a className="link wrap-anywhere" href={`mailto:${s.email}`}>{s.email}</a>], ["GSTIN", s.gstin], [t("hours"), hours],
  ];
  return (
    <Page title={t("about_title", { name: s.business_name })}>
      <div className="grid gap-6 lg:grid-cols-[1fr_24rem] lg:items-start">
        <div className="space-y-6">
          <p className="max-w-prose text-lg whitespace-pre-line">{pick(l, s.about_en, s.about_hi) || t("about_default")}</p>
          <section className="panel"><h2>{t("service_area")}</h2><p className="mt-1 text-lg">{pick(l, s.service_area_en, s.service_area_hi)}</p><p className="mt-3">{t("pincodes_we_serve")}</p><ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">{pins.map((p) => <li key={p.pincode}><b className="num">{p.pincode}</b> {pick(l, p.area_name, p.area_name_hi)}</li>)}</ul></section>
          {s.map_pin && <iframe title={t("map_title")} src={`https://www.google.com/maps?q=${s.map_pin}&z=16&hl=${l}&output=embed`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-80 w-full rounded-md border-2 border-white bg-board" />}
        </div>
        <section className="panel border-2 border-white"><h2>{t("business_info")}</h2>
          {!s.address_en && !s.phone && <div className="mt-3"><Notice>{t("info_soon")}</Notice></div>}
          <dl className="rows mt-1">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="py-2.5"><dt>{k}</dt><dd className="font-semibold whitespace-pre-line">{v}</dd></div>)}</dl>
          <div className="mt-3 flex flex-wrap gap-2">{map && <a className="btn btn-main" href={map} target="_blank" rel="noreferrer">{t("open_map")}</a>}{s.whatsapp && <a className="btn" href={waLink(s.whatsapp, t("wa_hello"))} target="_blank" rel="noreferrer">WhatsApp</a>}
            <VisitingCard card={{ name: s.business_name, tagline: t("footer_line"), owner: s.owner_name, phone: s.phone, whatsapp: s.whatsapp, email: s.email, address, hours, website, gstin: s.gstin, url: env.appUrl }} /></div>
        </section>
      </div>
    </Page>
  );
}
