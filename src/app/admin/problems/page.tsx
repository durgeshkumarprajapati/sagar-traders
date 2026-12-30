import Link from "next/link";
import { resolveProblem } from "@/app/actions/problems";
import { ActionForm, Area, Select, Submit } from "@/components/form";
import { ProblemPhotos } from "@/components/problems";
import { AutoRefresh } from "@/components/auto-refresh";
import { Empty, Page, Status } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { dateTime, waLink } from "@/lib/format";
import { pick, translator } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import type { OrderRow, Problem } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_problems") });
export default async function AdminProblems() {
  await requireRole("admin", "/admin/problems");
  const { t, l } = await getT(), q = () => db().from("order_problems").select("*");
  const [open, old] = await Promise.all([run<Problem[]>(q().eq("status", "open").order("created_at").limit(100)), run<Problem[]>(q().eq("status", "resolved").order("resolved_at", { ascending: false }).limit(50))]);
  const all = [...open, ...old], orders = all.length ? await run<OrderRow[]>(db().from("order_list").select("*").in("id", [...new Set(all.map((p) => p.order_id))])) : [];
  const card = (p: Problem) => {
    const o = orders.find((x) => x.id === p.order_id);
    if (!o) return null;
    const people = [[t("client"), o.contact_name, o.contact_phone, translator(o.customer_locale)("wa_about_order", { no: o.order_no })], [t("supplier"), pick(l, o.supplier_name, o.supplier_name_hi), o.supplier_phone, t("wa_about_order", { no: o.order_no })]];
    return (
      <li key={p.id} className={`panel ${p.status === "open" ? "border-2 border-white" : ""}`}>
        <div className="flex flex-wrap items-center gap-2"><h3>{t(`problem_${p.kind}`)}</h3><Link className="link num font-semibold" href={`/admin/orders/${o.id}`}>{t("order_no", { no: o.order_no })}</Link><Status s={o.status} t={t} /></div>
        <p className="num">{dateTime(p.created_at, l)}</p><p className="mt-1">{pick(l, o.items_en, o.items_hi)}</p>
        <p className="mt-2 max-w-prose text-lg whitespace-pre-line wrap-anywhere">{p.details}</p>
        <div className="max-w-md"><ProblemPhotos p={p} t={t} /></div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">{people.map(([who, name, phone, text]) => <div key={who}><p>{who}</p><p className="text-lg leading-tight font-bold">{name}</p><p className="num mb-2">+91 {phone}</p><div className="flex flex-wrap gap-2"><a className="btn btn-small" href={`tel:+91${phone}`} aria-label={t("call_name", { name })}>{t("call")}</a><a className="btn btn-small" target="_blank" rel="noreferrer" href={waLink(phone, text)} aria-label={t("wa_name", { name })}>WhatsApp</a></div></div>)}</div>
        {p.status === "resolved" ? <p className="mt-4 rounded-md bg-deep px-3 pt-2.5 pb-2 wrap-anywhere"><b>{t(`outcome_${p.outcome!}`)}</b><span className="block">{p.reply}</span></p>
          : <ActionForm action={resolveProblem.bind(null, p.id)} className="mt-4 space-y-4 border-t border-line pt-4"><Select name="outcome" label={t("f_outcome")} hint={t("outcome_hint")} defaultValue=""><option value="" disabled>{t("choose")}</option>{(["replacement", "refund", "no_action"] as const).map((k) => <option key={k} value={k}>{t(`outcome_${k}`)}</option>)}</Select><Area name="reply" label={t("f_reply")} hint={t("reply_hint")} maxLength={500} /><Submit>{t("problem_close")}</Submit></ActionForm>}
      </li>);
  };
  return (
    <Page title={t("nav_problems")}>
      <AutoRefresh />
      <h2 className="mb-3">{t("problems_open", { n: open.length })}</h2>
      {open.length ? <ul className="space-y-4">{open.map(card)}</ul> : <Empty text={t("problems_none")} />}
      {old.length > 0 && <section className="mt-8"><h2 className="mb-3">{t("problems_old")}</h2><ul className="space-y-4">{old.map(card)}</ul></section>}
    </Page>
  );
}
