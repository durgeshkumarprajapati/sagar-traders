import Link from "next/link";
import { redirect } from "next/navigation";
import { RateBoard } from "@/components/rate-board";
import { SearchBox } from "@/components/search-box";
import { Empty, Page } from "@/components/ui";
import { getProfile } from "@/lib/auth";
import { rpc } from "@/lib/db";
import { pick } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { getCategories } from "@/lib/settings";
import type { MaterialHit } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_materials") });

export default async function Search({ searchParams }: PageProps<"/search">) {
  if ((await getProfile())?.role === "supplier") redirect("/supplier/rates"); // suppliers see only their own products
  const sp = await searchParams;
  const q = String(sp.q ?? "").slice(0, 80).trim(), c = String(sp.c ?? "").slice(0, 60);
  const [{ t, l }, cats, hits] = await Promise.all([getT(), getCategories(), rpc<MaterialHit[]>("search_materials", { p_query: q, p_category: c || null, p_limit: 100 })]);
  const cat = cats.find((x) => x.slug === c);
  const href = (slug: string) => `/search?${new URLSearchParams({ ...(q && { q }), ...(slug && { c: slug }) })}`;
  return (
    <Page title={q ? t("results_for", { q }) : cat ? pick(l, cat.name_en, cat.name_hi) : t("all_materials")}>
      <SearchBox key={`${q}${c}`} t={t} q={q} c={c} />
      <nav className="-mx-4 my-5 flex gap-2 overflow-x-auto px-4 pb-1" aria-label={t("categories")}>
        {[{ id: "", slug: "", name_en: t("all"), name_hi: t("all") }, ...cats].map((x) => <Link key={x.slug} href={href(x.slug)} aria-current={x.slug === c ? "true" : undefined} className="btn btn-small whitespace-nowrap aria-[current]:border-white aria-[current]:bg-deep">{pick(l, x.name_en, x.name_hi)}</Link>)}
      </nav>
      {hits.length ? <RateBoard hits={hits} t={t} l={l} /> : <Empty text={t(q ? "no_results" : "no_materials_yet", { q })} href={q || c ? "/search" : undefined} cta={t("see_all_materials")} />}
    </Page>
  );
}
