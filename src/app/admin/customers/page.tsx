import { setUserActive, setUserPassword } from "@/app/actions/admin";
import { Results } from "@/components/instant";
import { Bones } from "@/components/skeleton";
import { ActionButton, ActionForm, Field, Submit } from "@/components/form";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { dateOnly } from "@/lib/format";
import { getT } from "@/lib/locale";
import type { Profile } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_customers") });
export default async function Customers({ searchParams }: PageProps<"/admin/customers">) {
  await requireRole("admin");
  const { t, l } = await getT(), q = String((await searchParams).q ?? "").replace(/[^\p{L}\p{M}\p{N} ]/gu, "").trim().slice(0, 40);
  let query = db().from("profiles").select("*").eq("role", "customer").order("created_at", { ascending: false }).limit(100);
  if (q) query = query.or(`full_name.ilike.*${q}*,phone.ilike.*${q}*`);
  const list = await run<Profile[]>(query);
  return (
    <Page title={t("nav_customers")}>
      <form className="mb-5 flex gap-2"><input className="input" type="search" name="q" defaultValue={q} aria-label={t("find_customer")} placeholder={t("find_customer")} /><button type="submit" className="btn btn-main">{t("search")}</button></form>
      <Results wait={<Bones kind="rows" />}>
      {list.length ? <ul className="rows panel py-0">{list.map((p) => <li key={p.id} className="py-3"><details><summary className="flex flex-wrap items-center justify-between gap-3"><span><b className="text-lg">{p.full_name}</b> {!p.is_active && <span className="tag border-warn">{t("blocked")}</span>}<span className="num block">+91 {p.phone}</span></span><span className="num">{t("joined", { d: dateOnly(p.created_at, l) })}</span></summary>
        <div className="flex flex-wrap items-end gap-4 pt-4 pb-2"><ActionForm action={setUserPassword.bind(null, p.id)} resetOnDone className="flex flex-wrap items-end gap-2"><Field name="password" type="password" label={t("f_set_password")} autoComplete="new-password" /><Submit className="btn">{t("save")}</Submit></ActionForm><a className="btn" href={`tel:+91${p.phone}`}>{t("call")}</a><ActionButton action={setUserActive.bind(null, p.id, !p.is_active)} confirm={t(p.is_active ? "block_confirm" : "unblock_confirm", { name: p.full_name })}>{t(p.is_active ? "block" : "unblock")}</ActionButton></div></details></li>)}</ul> : <Empty text={t("no_customers")} />}
      </Results>
    </Page>
  );
}
