import Link from "next/link";
import { followRate } from "@/app/actions/alerts";
import { ActionButton } from "@/components/form";
import { PushToggle } from "@/components/pwa";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { env } from "@/lib/env";
import { money } from "@/lib/format";
import { pick, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import type { Material, PublicOffer } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("alerts_title") });
export default async function Alerts() {
  const me = await requireRole("customer", "/alerts"), { t, l } = await getT();
  const mine = await run<{ material_id: string }[]>(db().from("price_alerts").select("material_id").eq("customer_id", me.id).order("created_at", { ascending: false })), ids = mine.map((x) => x.material_id);
  const [materials, offers] = ids.length ? await Promise.all([
    run<Material[]>(db().from("materials").select("*").in("id", ids)),
    run<Pick<PublicOffer, "material_id" | "sell_price">[]>(db().from("public_offers").select("material_id,sell_price").in("material_id", ids).eq("in_stock", true).order("sell_price"))]) : [[], []];
  return (
    <Page title={t("alerts_title")} wide={false}>
      <p className="-mt-3 mb-5 max-w-prose">{t("alerts_help")}</p>
      {ids.length ? <><PushToggle publicKey={env.vapid.publicKey} compact /><ul className="rows panel py-0">{ids.map((id) => { const m = materials.find((x) => x.id === id), low = offers.find((x) => x.material_id === id); return m && (
        <li key={id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4"><div><Link className="link text-lg font-bold" href={`/material/${id}`}>{pick(l, m.name_en, m.name_hi)}</Link><p>{low ? <><span className="rate text-xl">{money(low.sell_price)}</span> {t("per_unit", { unit: t(`u_${m.unit}` as Key) })}</> : t("out_of_stock")}</p></div><ActionButton className="btn btn-small" action={followRate.bind(null, id, false)}>{t("alerts_stop")}</ActionButton></li>); })}</ul></> : <Empty text={t("alerts_none")} href="/search" cta={t("see_all_materials")} />}
    </Page>
  );
}
