"use client";
import { useState } from "react";
import { saveOffer } from "@/app/actions/admin";
import { ActionForm, Check, Field, Select, Submit } from "@/components/form";
import { useT } from "@/components/i18n";
import { WarnIcon } from "@/components/icons";
import { fromPaise, gatewayFee, money, toPaise } from "@/lib/format";
import type { AdminOffer } from "@/lib/types";

/** Supplier rate + commission = sell price, worked out live, with a warning when the online payment fee eats the commission. */
export function RateForm({ supplierId, offer, materials, feeBp }: { supplierId: string; offer: AdminOffer | null; materials: { id: string; name: string }[]; feeBp: number }) {
  const { t } = useT();
  const [rate, setRate] = useState(offer ? fromPaise(offer.supplier_rate) : ""), [comm, setComm] = useState(offer ? fromPaise(offer.commission) : "");
  const r = toPaise(rate), c = toPaise(comm), sell = r !== null && c !== null ? r + c : null, fee = sell ? gatewayFee(sell, feeBp) : 0;
  return (
    <ActionForm action={saveOffer.bind(null, supplierId, offer?.id ?? "new")}>
      {!offer && <Select name="material_id" label={t("f_material")} defaultValue=""><option value="" disabled>{t("choose")}</option>{materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>}
      <div className="grid items-start gap-4 sm:grid-cols-4">
        <Field name="supplier_rate" label={t("f_supplier_rate")} value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" />
        <Field name="commission" label={t("f_commission")} value={comm} onChange={(e) => setComm(e.target.value)} inputMode="decimal" />
        <p><span className="mb-1 block font-semibold">{t("sell_price")}</span><output className="rate block text-3xl leading-[2.875rem]">{sell === null ? "–" : money(sell)}</output></p>
        <Field name="min_qty" label={t("f_min_qty")} defaultValue={offer ? Number(offer.min_qty) : 1} inputMode="decimal" />
      </div>
      {sell !== null && c !== null && fee > c && <p className="flex items-start gap-2"><WarnIcon className="mt-0.5 size-5" /><span className="max-w-prose">{t("fee_warning", { fee: money(fee), comm: money(c) })}</span></p>}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2"><Check name="in_stock" label={t("in_stock")} defaultChecked={offer?.in_stock ?? true} /><Check name="is_active" label={t("show_to_clients")} defaultChecked={offer?.is_active ?? true} /><Submit>{t(offer ? "save_rate" : "add_rate")}</Submit></div>
    </ActionForm>
  );
}
