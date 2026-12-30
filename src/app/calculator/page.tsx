import { Calculator } from "./form";
import { Page } from "@/components/ui";
import { getProfile } from "@/lib/auth";
import { kindOf } from "@/lib/calc";
import { db, run } from "@/lib/db";
import { getT } from "@/lib/locale";
import type { PublicOffer } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("calc_title") });
export default async function CalculatorPage() {
  const me = await getProfile(), { t } = await getT(), buyer = !me || me.role === "customer"; // suppliers do not see each other's rates
  const all = buyer ? await run<PublicOffer[]>(db().from("public_offers").select("*").in("category_slug", ["cement", "bricks", "sand", "steel"]).eq("in_stock", true).order("sell_price").limit(1000)) : [];
  const offers = all.flatMap((o) => { const kind = kindOf(o); return kind ? [{ id: o.id, kind, material_id: o.material_id, supplier_id: o.supplier_id, name_en: o.name_en, name_hi: o.name_hi, unit: o.unit, category_slug: o.category_slug, sell_price: o.sell_price, min_qty: Number(o.min_qty), supplier_name: o.supplier_name, supplier_name_hi: o.supplier_name_hi }] : []; });
  return <Page title={t("calc_title")}><p className="-mt-3 mb-5 max-w-prose text-lg">{t("calc_help")}</p><Calculator offers={offers} buyer={buyer} /></Page>;
}
