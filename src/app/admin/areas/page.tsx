import { savePincode, setPincodeActive } from "@/app/actions/admin";
import { ActionButton, ActionForm, Field, Submit } from "@/components/form";
import { Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { pick } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { getPincodes } from "@/lib/settings";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_areas") });
export default async function Areas() {
  await requireRole("admin");
  const [{ t, l }, list] = await Promise.all([getT(), getPincodes(false)]);
  return (
    <Page title={t("nav_areas")}>
      <p className="-mt-3 mb-5 max-w-prose">{t("areas_help")}</p>
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
        <ul className="rows panel py-0">{list.map((p) => (
          <li key={p.pincode} className="py-3"><details><summary className="flex items-center justify-between gap-3"><span><b className="num text-lg">{p.pincode}</b> {pick(l, p.area_name, p.area_name_hi)}</span><span className={`tag ${p.is_active ? "tag-solid" : "tag-quiet"}`}>{t(p.is_active ? "area_on" : "area_off")}</span></summary>
            <div className="space-y-3 pt-4 pb-2"><ActionForm action={savePincode.bind(null, p.pincode)}><div className="grid gap-4 sm:grid-cols-2"><Field name="area_name" label={t("f_area_name")} defaultValue={p.area_name} /><Field name="area_name_hi" label={t("f_area_name_hi")} defaultValue={p.area_name_hi} lang="hi" /></div><Submit className="btn">{t("save")}</Submit></ActionForm>
              <ActionButton action={setPincodeActive.bind(null, p.pincode, !p.is_active)}>{t(p.is_active ? "area_turn_off" : "area_turn_on")}</ActionButton></div></details></li>
        ))}</ul>
        <section className="panel"><h2 className="mb-3">{t("add_area")}</h2><ActionForm action={savePincode.bind(null, null)} resetOnDone><Field name="pincode" label={t("f_pincode")} inputMode="numeric" maxLength={6} /><Field name="area_name" label={t("f_area_name")} /><Field name="area_name_hi" label={t("f_area_name_hi")} lang="hi" /><Submit>{t("add_area")}</Submit></ActionForm></section>
      </div>
    </Page>
  );
}
