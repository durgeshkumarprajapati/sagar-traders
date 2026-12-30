import Link from "next/link";
import { redirect } from "next/navigation";
import { Results } from "@/components/instant";
import { Bones } from "@/components/skeleton";
import { RateBoard } from "@/components/rate-board";
import { SearchBox } from "@/components/search-box";
import { Empty, Page } from "@/components/ui";
import { getProfile } from "@/lib/auth";
import { rpc } from "@/lib/db";
import { find, noteMiss } from "@/lib/find";
import { waLink } from "@/lib/format";
import { pick } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { getCategories, getSettings } from "@/lib/settings";
import type { MaterialHit } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_materials") });

export default async function Search({ searchParams }: PageProps<"/search">) {
  const sp = await searchParams;
  const q = String(sp.q ?? "").slice(0, 80).trim(), inCat = String(sp.c ?? "").slice(0, 60);
  const voice = sp.v === "1", others = [sp.a ?? []].flat().slice(0, 2).map((x) => x.slice(0, 80).trim()).filter(Boolean);
  const [me, { t, l }, cats, s, found] = await Promise.all([getProfile(), getT(), getCategories(), getSettings(), q ? find(q, others, inCat) : null]), role = me?.role;
  if (role === "supplier") redirect("/supplier/rates"); // suppliers see only their own products
  if (found && role !== "admin") await noteMiss(found, voice);
  const c = found?.asked ? found.category : inCat;
  // Browsing, or only small talk such as "मुझे सामान चाहिए": show everything.
  const all = !found || !found.asked, hits = all ? await rpc<MaterialHit[]>("search_materials", { p_query: "", p_category: c || null, p_limit: 100 }) : found.full, close = all ? [] : found.close, said = found?.used ?? q;
  const cat = cats.find((x) => x.slug === c);
  const href = (slug: string) => `/search?${new URLSearchParams({ ...(q && { q }), ...(slug && { c: slug }) })}`;
  return (
    <Page title={q ? t("results_for", { q: said }) : cat ? pick(l, cat.name_en, cat.name_hi) : t("all_materials")}>
      <SearchBox key={`${said}${c}`} t={t} q={said} c={c} voice={role !== "admin"} />
      <nav className="-mx-4 my-5 flex gap-2 overflow-x-auto px-4 pb-1" aria-label={t("categories")}>
        {[{ id: "", slug: "", name_en: t("all"), name_hi: t("all") }, ...cats].map((x) => <Link key={x.slug} href={href(x.slug)} aria-current={x.slug === c ? "true" : undefined} className="btn btn-small whitespace-nowrap aria-[current]:border-white aria-[current]:bg-deep">{pick(l, x.name_en, x.name_hi)}</Link>)}
      </nav>
      <Results wait={<Bones kind="board" />}>
      {hits.length > 0 && <RateBoard hits={hits} t={t} l={l} />}
      {!hits.length && !close.length && <Empty text={t(all ? "no_materials_yet" : "no_results", { q: said })} href={q || c ? "/search" : undefined} cta={t("see_all_materials")} />}
      {close.length > 0 && <section className={hits.length ? "mt-8" : ""}><h2 className="mb-1">{t(hits.length ? "near_more" : "near_title")}</h2>{!hits.length && <p className="mb-3 max-w-prose">{t("near_help", { q: said })}</p>}<div className="mt-3"><RateBoard hits={close} t={t} l={l} /></div></section>}
      {!all && !hits.some((h) => h.in_stock !== false) && s.phone && <section className="panel mt-6 border-2 border-white"><h2>{t("ask_us")}</h2><p className="mt-1 mb-4 max-w-prose">{t("ask_us_text")}</p><p className="flex flex-wrap gap-2"><a className="btn btn-main" href={`tel:+91${s.phone}`}>{t("call")}</a><a className="btn" target="_blank" rel="noreferrer" href={waLink(s.whatsapp || s.phone, t("wa_need", { q: said }))}>WhatsApp</a></p></section>}
      </Results>
    </Page>
  );
}
