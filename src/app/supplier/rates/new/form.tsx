"use client";
import { useState } from "react";
import { sendRequest } from "@/app/actions/offers";
import { ActionForm, Field, PhotoField, Select, Submit } from "@/components/form";
import { useT } from "@/components/i18n";
import { UNITS } from "@/lib/format";
import type { Key } from "@/lib/i18n";

export function NewProductForm({ materials, categories }: { materials: { id: string; name: string; unit: string; image: string }[]; categories: { id: string; name: string }[] }) {
  const { t } = useT();
  const [source, setSource] = useState<"list" | "new">(materials.length ? "list" : "new"), [picked, setPicked] = useState(""), [unit, setUnit] = useState("bag");
  const listed = source === "list" ? materials.find((m) => m.id === picked) : undefined;
  const per = source === "list" ? listed?.unit : t(`u_${unit}` as Key);
  return (
    <ActionForm action={sendRequest.bind(null, null)}>
      <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 font-semibold">{t("which_product")}</legend>
        {(["list", "new"] as const).map((x) => <label key={x} className={`flex items-start gap-3 rounded-md border-2 p-3 ${source === x ? "border-white bg-deep" : "border-line"}`}><input type="radio" name="source" value={x} checked={source === x} disabled={x === "list" && !materials.length} onChange={() => setSource(x)} className="mt-0.5" /><span><b className="block">{t(`src_${x}`)}</b>{t(`src_${x}_help`)}</span></label>)}
      </fieldset>
      {source === "list" ? <Select name="material_id" label={t("f_material")} value={picked} onChange={(e) => setPicked(e.target.value)}><option value="" disabled>{t("choose")}</option>{materials.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}</Select> : <>
        <div className="grid gap-4 sm:grid-cols-2"><Field name="name_en" label={t("f_product_name")} hint={t("product_name_hint")} /><Field name="name_hi" label={t("f_name_hi_opt")} lang="hi" />
          <Select name="category_id" label={t("f_category")} defaultValue=""><option value="" disabled>{t("choose")}</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Select name="unit" label={t("f_unit")} value={unit} onChange={(e) => setUnit(e.target.value)}>{UNITS.map((u) => <option key={u} value={u}>{t(`u_${u}` as Key)}</option>)}</Select>
          <Field name="brand" label={t("f_brand_opt")} /></div></>}
      <PhotoField key={listed?.id ?? source} label={t("f_photo_opt")} hint={t(listed?.image ? "photo_has_hint" : "photo_new_hint")} current={listed?.image} />
      <div className="grid gap-4 sm:grid-cols-2"><Field name="supplier_rate" label={per ? t("f_your_rate", { unit: per }) : t("f_your_rate_plain")} hint={t("rate_with_gst")} inputMode="decimal" /><Field name="min_qty" label={t("f_min_qty")} defaultValue="1" inputMode="decimal" /></div>
      <Field name="note" label={t("f_note_admin")} maxLength={300} />
      <Submit className="btn btn-main w-full">{t("send_for_approval")}</Submit>
    </ActionForm>
  );
}
