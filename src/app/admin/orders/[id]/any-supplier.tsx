"use client";
import { useState } from "react";
import { reassignOrderTo } from "@/app/actions/admin";
import { ActionForm, Field, Select, Submit } from "@/components/form";
import { useT } from "@/components/i18n";
import { WarnIcon } from "@/components/icons";
import { fromPaise, money, toPaise } from "@/lib/format";

type Item = { id: string; name: string; qty: number; unit: string; sell: number };
type Other = { id: string; name: string; phone: string; delivery: number; rates: Record<string, number> };

/** Any other supplier, also without listed rates: call them, agree a rate, and give them the order. */
export function AnySupplier({ orderId, total, items, others }: { orderId: string; total: number; items: Item[]; others: Other[] }) {
  const { t } = useT(), [to, setTo] = useState(""), [rates, setRates] = useState<Record<string, string>>({}), [fee, setFee] = useState("");
  const s = others.find((x) => x.id === to);
  const pick = (id: string) => {
    const n = others.find((x) => x.id === id);
    setTo(id); setFee(n ? fromPaise(n.delivery) : ""); setRates(Object.fromEntries(items.map((i) => [i.id, n?.rates[i.id] ? fromPaise(n.rates[i.id]) : ""])));
  };
  const lines = items.map((i) => { const r = toPaise(rates[i.id] ?? ""); return r ? Math.round(i.qty * r) : null; }), d = toPaise(fee);
  const pay = d === null || lines.includes(null) ? null : lines.reduce<number>((n, x) => n + (x ?? 0), d);
  return (
    <ActionForm action={reassignOrderTo.bind(null, orderId, items.map((i) => i.id))} className="space-y-4 pt-3">
      <Select name="supplier_id" label={t("supplier")} value={to} onChange={(e) => pick(e.target.value)}><option value="" disabled>{t("choose")}</option>{others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
      {s && <>
        <p><a className="btn" href={`tel:+91${s.phone}`}>{t("call_name", { name: s.name })}</a></p>
        <p className="max-w-prose">{t("any_rates_help")}</p>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          {items.map((i) => <Field key={i.id} name={`rate_${i.id}`} label={t("any_rate", { item: i.name, unit: i.unit })} hint={t("any_rate_hint", { a: money(i.sell) })} value={rates[i.id] ?? ""} onChange={(e) => setRates({ ...rates, [i.id]: e.target.value })} inputMode="decimal" autoComplete="off" />)}
          <Field name="delivery" label={t("any_delivery")} value={fee} onChange={(e) => setFee(e.target.value)} inputMode="decimal" autoComplete="off" />
        </div>
        {pay !== null && <div role="status"><p className="text-lg font-bold">{t("reassign_math", { pay: money(pay), m: money(total - pay) })}</p>
          {pay > total && <p className="mt-1 flex items-start gap-2 font-semibold"><WarnIcon className="mt-0.5 size-5" />{t("reassign_loss", { m: money(pay - total) })}</p>}</div>}
        <Submit>{t("give_to", { name: s.name })}</Submit>
      </>}
    </ActionForm>
  );
}
