import { setReviewHidden } from "@/app/actions/admin";
import { ActionButton } from "@/components/form";
import { Empty, Page, Stars } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { dateTime } from "@/lib/format";
import { getT } from "@/lib/locale";

type R = { id: string; rating: number; comment: string; is_hidden: boolean; created_at: string; supplier_name: string; customer_name: string; order_no: string };
export const generateMetadata = async () => ({ title: (await getT()).t("nav_reviews") });
export default async function Reviews() {
  await requireRole("admin");
  const { t, l } = await getT();
  const list = await run<R[]>(db().from("review_list").select("*").order("created_at", { ascending: false }).limit(100));
  return <Page title={t("nav_reviews")}>{list.length ? <ul className="rows panel py-0">{list.map((r) => <li key={r.id} className="flex flex-wrap items-start justify-between gap-4 py-4"><div className="max-w-prose"><p className="flex flex-wrap items-center gap-2"><Stars value={r.rating} t={t} /><b>{r.supplier_name}</b>{r.is_hidden && <span className="tag tag-quiet">{t("hidden")}</span>}</p><p className="mt-1">{r.comment || t("no_comment")}</p><p className="num whitespace-normal">{r.customer_name}, {r.order_no}, {dateTime(r.created_at, l)}</p></div><ActionButton className="btn btn-small" action={setReviewHidden.bind(null, r.id, !r.is_hidden)}>{t(r.is_hidden ? "show_review" : "hide_review")}</ActionButton></li>)}</ul> : <Empty text={t("no_reviews")} />}</Page>;
}
