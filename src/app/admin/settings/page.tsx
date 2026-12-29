import Link from "next/link";
import { saveSettings } from "@/app/actions/admin";
import { ActionForm, Area, Check, Field, Submit } from "@/components/form";
import { Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getT } from "@/lib/locale";
import { getSettings } from "@/lib/settings";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_settings") });
export default async function Settings() {
  await requireRole("admin");
  const [{ t }, s] = await Promise.all([getT(), getSettings()]);
  const two = "grid gap-4 sm:grid-cols-2";
  return (
    <Page title={t("nav_settings")} wide={false}>
      <ActionForm action={saveSettings} className="space-y-6">
        <section className="panel space-y-4"><h2>{t("business_info")}</h2><p>{t("business_help")}</p>
          <div className={two}><Field name="business_name" label={t("f_business")} defaultValue={s.business_name} /><Field name="owner_name" label={t("f_owner")} defaultValue={s.owner_name} /><Field name="phone" label={t("f_phone")} defaultValue={s.phone} type="tel" /><Field name="whatsapp" label={t("f_whatsapp")} defaultValue={s.whatsapp} type="tel" /><Field name="email" label={t("f_email")} defaultValue={s.email} type="email" /><Field name="gstin" label="GSTIN" defaultValue={s.gstin} maxLength={15} /><Field name="pan" label="PAN" defaultValue={s.pan} maxLength={10} /><Field name="map_url" label={t("f_map")} defaultValue={s.map_url} type="url" placeholder="https://maps.app.goo.gl/" /><Field name="map_pin" label={t("f_map_pin")} hint={t("map_pin_hint")} defaultValue={s.map_pin} /></div>
          <div className={two}><Area name="address_en" label={t("f_address_en")} defaultValue={s.address_en} /><Area name="address_hi" label={t("f_address_hi")} defaultValue={s.address_hi} lang="hi" /><Field name="hours_en" label={t("f_hours_en")} defaultValue={s.hours_en} /><Field name="hours_hi" label={t("f_hours_hi")} defaultValue={s.hours_hi} lang="hi" /></div>
          <Area name="about_en" label={t("f_about_en")} defaultValue={s.about_en} rows={5} /><Area name="about_hi" label={t("f_about_hi")} defaultValue={s.about_hi} rows={5} lang="hi" /></section>
        <section className="panel space-y-4"><h2>{t("service_area")}</h2><div className={two}><Field name="service_area_en" label={t("f_area_en")} defaultValue={s.service_area_en} /><Field name="service_area_hi" label={t("f_area_hi")} defaultValue={s.service_area_hi} lang="hi" /></div><p><Link className="link font-semibold" href="/admin/areas">{t("edit_areas")}</Link></p></section>
        <section className="panel space-y-4"><h2>{t("order_rules")}</h2><div className={two}><Field name="cod_min_percent" label={t("f_cod_percent")} hint={t("cod_percent_hint")} defaultValue={s.cod_min_percent} inputMode="numeric" /><Field name="gateway_fee_bp" label={t("f_fee_percent")} hint={t("fee_percent_hint")} defaultValue={s.gateway_fee_bp / 100} inputMode="decimal" /></div><Check name="orders_open" label={t("f_orders_open")} defaultChecked={s.orders_open} /></section>
        <Submit>{t("save_settings")}</Submit>
      </ActionForm>
    </Page>
  );
}
