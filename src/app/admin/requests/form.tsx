"use client";
import { useState } from "react";
import { approveRequest, rejectRequest } from "@/app/actions/offers";
import { ActionForm, Area, Field, PhotoField, Select, Submit } from "@/components/form";
import { useT } from "@/components/i18n";
import { WarnIcon } from "@/components/icons";
import { fromPaise, gatewayFee, money, toPaise } from "@/lib/format";

type Item = { id: string; name: string };
type R = { photo: string; photo_now: string; id: string; isNew: boolean; rate: number; commission: number | null; name_en: string; name_hi: string; brand: string; category_id: string };

/* eslint-disable @next/next/no-img-element */
const Shot = ({ src, label }: { src: string; label: string }) => <a href={src} target="_blank" rel="noreferrer" className="block w-36"><img src={src} alt="" className="size-36 rounded-md border border-line bg-deep object-contain" /><span className="mt-1 block">{label}</span></a>;

/** Set the commission and approve, or refuse with a reason. */
export function RequestForm({ r, categories, matches, feeBp }: { r: R; categories: Item[]; matches: (Item & { image: string })[]; feeBp: number }) {
  const { t } = useT(), [comm, setComm] = useState(r.commission === null ? "" : fromPaise(r.commission)), [match, setMatch] = useState<"new" | "existing">("new"), [no, setNo] = useState(false), [same, setSame] = useState(""), [keep, setKeep] = useState(true);
  const now = r.isNew ? (match === "existing" ? (matches.find((m) => m.id === same)?.image ?? "") : "") : r.photo_now;
  const c = toPaise(comm), sell = c === null ? null : r.rate + c, fee = sell ? gatewayFee(sell, feeBp) : 0;
  if (no) return <ActionForm action={rejectRequest.bind(null, r.id)} className="mt-4 space-y-4 border-t border-line pt-4"><Area name="reason" label={t("f_reason")} hint={t("reject_hint")} maxLength={300} /><div className="flex flex-wrap gap-2"><Submit>{t("reject_product")}</Submit><button type="button" className="btn" onClick={() => setNo(false)}>{t("go_back")}</button></div></ActionForm>;
  return (
    <ActionForm action={approveRequest.bind(null, r.id, r.isNew)} className="mt-4 space-y-4 border-t border-line pt-4">
      {r.isNew && <>
        <fieldset className="flex flex-wrap gap-x-6 gap-y-2"><legend className="mb-1 font-semibold">{t("in_list_question")}</legend>
          <label className="flex items-center gap-2"><input type="radio" name="match" value="new" checked={match === "new"} onChange={() => setMatch("new")} />{t("match_new")}</label>
          {matches.length > 0 && <label className="flex items-center gap-2"><input type="radio" name="match" value="existing" checked={match === "existing"} onChange={() => setMatch("existing")} />{t("match_existing")}</label>}</fieldset>
        {match === "existing" ? <Select name="use_material_id" label={t("f_same_as")} hint={t("same_as_hint")} value={same} onChange={(e) => { setSame(e.target.value); setKeep(!matches.find((m) => m.id === e.target.value)?.image); }}><option value="" disabled>{t("choose")}</option>{matches.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select> :
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Field name="name_en" label={t("f_name_en")} defaultValue={r.name_en} /><Field name="name_hi" label={t("f_name_hi")} defaultValue={r.name_hi} lang="hi" /><Field name="brand" label={t("f_brand")} defaultValue={r.brand} />
            <Select name="category_id" label={t("f_category")} defaultValue={r.category_id}>{categories.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select><Field name="hsn" label="HSN" inputMode="numeric" /><Field name="gst_rate" label={t("f_gst_rate")} defaultValue="18" inputMode="decimal" />
            <Field className="sm:col-span-2 lg:col-span-3" name="keywords" label={t("f_keywords")} hint={t("keywords_hint")} /></div>}
      </>}
      <fieldset className="flex flex-wrap items-start gap-x-8 gap-y-4"><legend className="mb-2 font-semibold">{t("photo_for_clients")}</legend>
        {now && <Shot src={now} label={t("photo_now")} />}
        {r.photo && <div><Shot src={r.photo} label={t("photo_from_supplier")} /><label className="mt-1 flex items-center gap-3 py-1 font-semibold"><input type="checkbox" name="use_photo" checked={keep} onChange={(e) => setKeep(e.target.checked)} />{t("photo_use")}</label></div>}
        <PhotoField label={t(r.photo || now ? "photo_own" : "f_photo_opt")} hint={t("photo_shared_hint")} className="min-w-56 max-w-prose flex-1" />
      </fieldset>
      <div className="grid items-start gap-4 sm:grid-cols-3"><Field name="commission" label={t("f_commission")} value={comm} onChange={(e) => setComm(e.target.value)} inputMode="decimal" autoComplete="off" />
        <p className="sm:col-span-2"><span className="mb-1 block font-semibold">{t("client_will_see")}</span><output className="rate block text-3xl leading-[2.875rem]">{sell === null ? "–" : money(sell)}</output></p></div>
      {sell !== null && c !== null && fee > c && <p className="flex items-start gap-2"><WarnIcon className="mt-0.5 size-5" /><span className="max-w-prose">{t("fee_warning", { fee: money(fee), comm: money(c) })}</span></p>}
      <div className="flex flex-wrap gap-2"><Submit>{t("approve_product")}</Submit><button type="button" className="btn" onClick={() => setNo(true)}>{t("reject_product")}</button></div>
    </ActionForm>
  );
}
