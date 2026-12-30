import { reportProblem } from "@/app/actions/problems";
import { ActionForm, Area, PhotoField, Select, Submit } from "./form";
import { dateTime } from "@/lib/format";
import type { T } from "@/lib/i18n";
import type { Locale, Problem } from "@/lib/types";

export const PROBLEMS = ["short", "damaged", "wrong", "other"] as const;

export function ProblemPhotos({ p, t }: { p: Problem; t: T }) {
  if (!p.photos.length) return null;
  return <ul className="mt-3 grid grid-cols-3 gap-3">{p.photos.map((x, i) => (
    <li key={x}><a href={`/api/problem/${p.id}/${i}`} target="_blank" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/problem/${p.id}/${i}`} alt={t("problem_photo_n", { n: i + 1 })} loading="lazy" className="aspect-square w-full rounded-md object-cover" /></a></li>
  ))}</ul>;
}
/** What was reported on an order, and the answer. */
export function Problems({ list, t, l, view }: { list: Problem[]; t: T; l: Locale; view: "client" | "supplier" | "admin" }) {
  if (!list.length) return null;
  return (
    <section className="panel border-2 border-warn">
      <h2>{t("problem_title")}</h2>
      <ul className="rows">{list.map((p) => (
        <li key={p.id} className="py-3"><p className="flex flex-wrap items-center gap-2"><b className="text-lg">{t(`problem_${p.kind}`)}</b><span className={`tag ${p.status === "open" ? "tag-solid" : "tag-quiet"}`}>{t(p.status === "open" ? "problem_open" : "problem_resolved")}</span></p>
          <p className="num">{dateTime(p.created_at, l)}</p>
          <p className="mt-1 max-w-prose whitespace-pre-line wrap-anywhere">{p.details}</p>
          <ProblemPhotos p={p} t={t} />
          {p.status === "resolved" ? <p className="mt-3 rounded-md bg-deep px-3 pt-2.5 pb-2 wrap-anywhere"><b>{t(`outcome_${p.outcome!}`)}</b><span className="block">{p.reply}</span></p>
            : view !== "admin" && <p className="mt-3">{t(view === "client" ? "problem_wait" : "problem_wait_supplier")}</p>}
          {view === "admin" && p.status === "open" && <p className="mt-3"><a className="btn btn-main" href="/admin/problems">{t("problem_answer")}</a></p>}</li>
      ))}</ul>
    </section>
  );
}
export function ProblemForm({ orderId, t }: { orderId: string; t: T }) {
  return (
    <details className="panel"><summary className="text-lg font-semibold">{t("problem_report")}</summary>
      <p className="mt-2 max-w-prose">{t("problem_help")}</p>
      <ActionForm action={reportProblem.bind(null, orderId)} className="mt-4 space-y-4">
        <Select name="kind" label={t("f_problem")} defaultValue=""><option value="" disabled>{t("choose")}</option>{PROBLEMS.map((k) => <option key={k} value={k}>{t(`problem_${k}`)}</option>)}</Select>
        <Area name="details" label={t("f_problem_details")} placeholder={t("problem_example")} maxLength={1000} />
        <PhotoField name="photo1" label={t("f_problem_photo")} hint={t("problem_photo_hint")} /><PhotoField name="photo2" label={t("f_photo_more")} /><PhotoField name="photo3" label={t("f_photo_more")} />
        <Submit>{t("problem_send")}</Submit>
      </ActionForm>
    </details>
  );
}
