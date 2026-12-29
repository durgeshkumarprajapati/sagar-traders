import { NewProductForm } from "./form";
import { Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { pick, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { getCategories } from "@/lib/settings";
import type { Material } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("add_product") });
export default async function NewProduct() {
  const me = await requireRole("supplier", "/supplier/rates/new");
  const { t, l } = await getT();
  const [materials, mine, asked, cats] = await Promise.all([
    run<Material[]>(db().from("materials").select("id,name_en,name_hi,unit,image_url").eq("is_active", true).order("name_en").limit(1000)),
    run<{ material_id: string }[]>(db().from("offers").select("material_id").eq("supplier_id", me.supplier_id!).eq("is_active", true)),
    run<{ material_id: string | null }[]>(db().from("offer_requests").select("material_id").eq("supplier_id", me.supplier_id!).eq("status", "pending")), getCategories()]);
  const taken = new Set([...mine, ...asked].map((x) => x.material_id));
  return <Page title={t("add_product")} wide={false}><p className="-mt-3 mb-5">{t("add_product_help")}</p><div className="panel"><NewProductForm
    materials={materials.filter((m) => !taken.has(m.id)).map((m) => ({ id: m.id, name: pick(l, m.name_en, m.name_hi), unit: t(`u_${m.unit}` as Key), image: m.image_url }))}
    categories={cats.map((c) => ({ id: c.id, name: pick(l, c.name_en, c.name_hi) }))} /></div></Page>;
}
