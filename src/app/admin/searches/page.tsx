import { forgetSearch, teachSearch } from "@/app/actions/searches";
import { ActionButton, ActionForm, Select, Submit } from "@/components/form";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { dateOnly } from "@/lib/format";
import { pick } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { keep } from "@/lib/search";
import { getCategories } from "@/lib/settings";
import type { Material } from "@/lib/types";

type Miss = { query: string; kind: "none" | "close" | "stock"; times: number; by_voice: number; last_at: string };
export const generateMetadata = async () => ({ title: (await getT()).t("nav_searches") });
export default async function Searches() {
  await requireRole("admin", "/admin/searches");
  const [{ t, l }, list, materials, cats] = await Promise.all([getT(), run<Miss[]>(db().from("search_misses").select("*").order("times", { ascending: false }).order("last_at", { ascending: false }).limit(100)),
    run<Pick<Material, "id" | "name_en" | "name_hi" | "category_id">[]>(db().from("materials").select("id,name_en,name_hi,category_id").eq("is_active", true).order("name_en").limit(1000)), getCategories()]);
  return (
    <Page title={t("nav_searches")}>
      <p className="-mt-3 mb-5 max-w-prose">{t("searches_help")}</p>
      {!list.length ? <Empty text={t("searches_none")} /> : <ul className="rows panel py-0">{list.map((m) => (
        <li key={m.query} className="py-4"><div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0"><p className="flex flex-wrap items-center gap-2"><b className="text-lg wrap-anywhere">{m.query}</b><span className={`tag ${m.kind === "none" ? "tag-solid" : "tag-quiet"}`}>{t(`miss_${m.kind}`)}</span></p>
            <p className="num whitespace-normal">{t("searched_times", { n: m.times })}{m.by_voice > 0 && `, ${t("by_voice", { n: m.by_voice })}`}. {t("last_on", { d: dateOnly(m.last_at, l) })}</p></div>
          <ActionButton className="btn btn-small" action={forgetSearch.bind(null, m.query)}>{t("search_remove")}</ActionButton></div>
          {m.kind !== "stock" && keep(m.query) && <details className="mt-2"><summary className="py-1 font-semibold">{t("teach_open")}</summary>
            <ActionForm action={teachSearch.bind(null, m.query)} className="mt-2 max-w-xl space-y-3"><Select name="material_id" label={t("teach_which")} hint={t("teach_hint", { w: keep(m.query) })} defaultValue=""><option value="" disabled>{t("choose")}</option>
              {cats.map((c) => { const own = materials.filter((x) => x.category_id === c.id); return own.length > 0 && <optgroup key={c.id} label={pick(l, c.name_en, c.name_hi)}>{own.map((x) => <option key={x.id} value={x.id}>{pick(l, x.name_en, x.name_hi)}</option>)}</optgroup>; })}</Select><Submit>{t("teach_save")}</Submit></ActionForm></details>}</li>
      ))}</ul>}
    </Page>
  );
}
