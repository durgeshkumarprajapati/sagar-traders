import { deleteSite, saveSite } from "@/app/actions/sites";
import { ActionButton, ActionForm, Area, Field, Submit } from "@/components/form";
import { Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import type { T } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import type { Site } from "@/lib/types";

const Fields = ({ s, t }: { s?: Site; t: T }) => (
  <>
    <Field name="label" label={t("f_site_name")} placeholder={t("site_name_example")} defaultValue={s?.label} maxLength={40} autoComplete="off" />
    <div className="grid gap-4 sm:grid-cols-2"><Field name="contact_name" label={t("f_contact_name")} defaultValue={s?.contact_name} autoComplete="name" /><Field name="contact_phone" label={t("f_contact_phone")} defaultValue={s?.contact_phone} type="tel" inputMode="tel" autoComplete="tel-national" /></div>
    <Area name="address" label={t("f_address")} defaultValue={s?.address} autoComplete="street-address" />
    <div className="grid gap-4 sm:grid-cols-2"><Field name="landmark" label={t("f_landmark")} defaultValue={s?.landmark} /><Field name="pincode" label={t("f_pincode")} defaultValue={s?.pincode} inputMode="numeric" maxLength={6} autoComplete="postal-code" /></div>
  </>
);

export const generateMetadata = async () => ({ title: (await getT()).t("my_sites") });
export default async function Sites() {
  const me = await requireRole("customer", "/sites"), { t } = await getT();
  const list = await run<Site[]>(db().from("client_sites").select("id,label,contact_name,contact_phone,address,landmark,pincode").eq("customer_id", me.id).order("created_at"));
  return (
    <Page title={t("my_sites")} wide={false}>
      <p className="-mt-3 mb-5 max-w-prose">{t("my_sites_help")}</p>
      {list.length > 0 && <ul className="rows panel mb-6 py-0">{list.map((s) => (
        <li key={s.id} className="py-4"><p className="text-lg font-bold">{s.label}</p><p className="wrap-anywhere">{s.address}{s.landmark && `, ${s.landmark}`}, {s.pincode}</p><p className="num whitespace-normal">{s.contact_name}, +91 {s.contact_phone}</p>
          <details className="mt-1"><summary className="py-1 font-semibold">{t("change_site")}</summary><ActionForm key={JSON.stringify(s)} action={saveSite.bind(null, s.id)} className="space-y-4 pt-2"><Fields s={s} t={t} /><Submit>{t("save")}</Submit></ActionForm>
            <div className="mt-3"><ActionButton action={deleteSite.bind(null, s.id)} confirm={t("delete_site_confirm", { name: s.label })}>{t("delete_site")}</ActionButton></div></details></li>
      ))}</ul>}
      <section className="panel"><h2 className="mb-3">{t("add_site")}</h2><ActionForm action={saveSite.bind(null, "new")} resetOnDone><Fields t={t} /><Submit>{t("add_site")}</Submit></ActionForm></section>
    </Page>
  );
}
