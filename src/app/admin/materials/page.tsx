import Link from "next/link";
import { saveCategory } from "@/app/actions/admin";
import { ActionForm, Field, Submit } from "@/components/form";
import { MaterialArt } from "@/components/icons";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { pick, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { getCategories } from "@/lib/settings";
import type { Material } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_materials") });
export default async function Materials() {
  await requireRole("admin");
  const { t, l } = await getT();
  const [cats, list] = await Promise.all([getCategories(), run<Material[]>(db().from("materials").select("*").order("name_en").limit(1000))]);
  return (
    <Page title={t("nav_materials")} side={<Link href="/admin/materials/new" className="btn btn-main">{t("add_material")}</Link>}>
      <p className="-mt-3 mb-5 max-w-prose">{t("materials_help")}</p>
      {!list.length && <Empty text={t("no_materials_admin")} />}
      <div className="space-y-6">{cats.map((c) => { const own = list.filter((m) => m.category_id === c.id); return own.length > 0 && <section key={c.id}><h2 className="mb-2">{pick(l, c.name_en, c.name_hi)}</h2><ul className="rows panel py-0">{own.map((m) => <li key={m.id}><Link href={`/admin/materials/${m.id}`} className="-mx-4 flex items-center gap-3 px-4 py-3 hover:bg-lift"><MaterialArt slug={c.slug} src={m.image_url} className="size-11" /><span className="flex-1"><b className="block">{pick(l, m.name_en, m.name_hi)}</b>{t("per_unit", { unit: t(`u_${m.unit}` as Key) })}, HSN {m.hsn || "–"}, GST {Number(m.gst_rate)}%</span>{!m.image_url && <span className="tag">{t("no_photo")}</span>}{!m.is_active && <span className="tag tag-quiet">{t("hidden")}</span>}</Link></li>)}</ul></section>; })}</div>
      <section className="panel mt-8 max-w-xl"><h2 className="mb-3">{t("add_category")}</h2><ActionForm action={saveCategory} resetOnDone><div className="grid gap-4 sm:grid-cols-2"><Field name="name_en" label={t("f_name_en")} /><Field name="name_hi" label={t("f_name_hi")} lang="hi" /></div><Submit className="btn">{t("add_category")}</Submit></ActionForm></section>
    </Page>
  );
}
