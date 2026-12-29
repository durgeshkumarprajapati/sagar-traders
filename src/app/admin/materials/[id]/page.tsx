import { notFound } from "next/navigation";
import { saveMaterial } from "@/app/actions/admin";
import { ActionForm, Area, Check, Field, PhotoField, Select, Submit } from "@/components/form";
import { Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { UNITS } from "@/lib/format";
import { pick, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { getCategories } from "@/lib/settings";
import type { Material } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_materials") });
export default async function MaterialEdit({ params }: PageProps<"/admin/materials/[id]">) {
  const { id } = await params;
  await requireRole("admin");
  const { t, l } = await getT(), cats = await getCategories();
  if (id !== "new" && !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const m = id === "new" ? null : await run<Material | null>(db().from("materials").select("*").eq("id", id).maybeSingle());
  if (id !== "new" && !m) notFound();
  return (
    <Page title={m ? pick(l, m.name_en, m.name_hi) : t("add_material")} wide={false}>
      <div className="panel"><ActionForm action={saveMaterial.bind(null, id)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="name_en" label={t("f_name_en")} defaultValue={m?.name_en} /><Field name="name_hi" label={t("f_name_hi")} defaultValue={m?.name_hi} lang="hi" />
          <Select name="category_id" label={t("f_category")} defaultValue={m?.category_id ?? ""}><option value="" disabled>{t("choose")}</option>{cats.map((c) => <option key={c.id} value={c.id}>{pick(l, c.name_en, c.name_hi)}</option>)}</Select>
          <Select name="unit" label={t("f_unit")} defaultValue={m?.unit ?? "bag"}>{UNITS.map((u) => <option key={u} value={u}>{t(`u_${u}` as Key)}</option>)}</Select>
          <Field name="brand" label={t("f_brand")} defaultValue={m?.brand} /><Field name="hsn" label="HSN" defaultValue={m?.hsn} inputMode="numeric" /><Field name="gst_rate" label={t("f_gst_rate")} defaultValue={m ? Number(m.gst_rate) : 18} inputMode="decimal" />
        </div>
        <Field name="keywords" label={t("f_keywords")} hint={t("keywords_hint")} defaultValue={m?.keywords} />
        <Area name="description_en" label={t("f_desc_en")} defaultValue={m?.description_en} /><Area name="description_hi" label={t("f_desc_hi")} defaultValue={m?.description_hi} lang="hi" />
        <PhotoField key={m?.image_url} label={t("f_photo")} hint={t("photo_hint")} current={m?.image_url} />
        {m?.image_url && <Check name="remove_photo" label={t("remove_photo")} />}
        <Check name="is_active" label={t("show_to_clients")} defaultChecked={m?.is_active ?? true} />
        <Submit>{t("save_material")}</Submit>
      </ActionForm></div>
    </Page>
  );
}
