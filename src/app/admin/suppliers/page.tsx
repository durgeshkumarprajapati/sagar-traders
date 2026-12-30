import Link from "next/link";
import { Empty, Page, Rating } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { getT } from "@/lib/locale";
import type { Supplier } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_suppliers") });
export default async function Suppliers() {
  await requireRole("admin");
  const { t } = await getT();
  const [list, offers, ratings] = await Promise.all([run<Supplier[]>(db().from("suppliers").select("*").order("name")), run<{ supplier_id: string }[]>(db().from("offers").select("supplier_id").eq("is_active", true).limit(5000)), run<{ supplier_id: string; rating: number; review_count: number }[]>(db().from("supplier_ratings").select("*"))]);
  return (
    <Page title={t("nav_suppliers")} side={<Link href="/admin/suppliers/new" className="btn btn-main">{t("add_supplier")}</Link>}>
      {list.length ? <ul className="rows panel py-0">{list.map((s) => { const r = ratings.find((x) => x.supplier_id === s.id); return <li key={s.id}><Link href={`/admin/suppliers/${s.id}`} className="-mx-4 flex flex-wrap items-center justify-between gap-x-4 px-4 py-4 hover:bg-lift"><span><b className="text-lg">{s.name}</b> {!s.is_active && <span className="tag tag-quiet">{t("hidden")}</span>}{s.paused_at && <span className="tag ml-1 border-warn">{t("closed_now")}</span>}<span className="num block">{s.contact_name && `${s.contact_name}, `}+91 {s.phone}</span></span><span className="text-right">{t("n_materials", { n: offers.filter((o) => o.supplier_id === s.id).length })}<span className="block"><Rating value={r?.rating ?? 0} count={r?.review_count ?? 0} t={t} /></span></span></Link></li>; })}</ul> : <Empty text={t("no_suppliers")} href="/admin/suppliers/new" cta={t("add_supplier")} />}
    </Page>
  );
}
