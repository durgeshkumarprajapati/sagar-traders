"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { finishPayment, placeOrder, type Checkout } from "@/app/actions/orders";
import { cart, useCart } from "@/components/cart-store";
import { ActionForm, Area, ErrorBox, Field, Submit } from "@/components/form";
import { useT } from "@/components/i18n";
import { openRazorpay } from "@/components/pay";
import { useToast } from "@/components/toast";
import { useOffers } from "@/components/use-offers";
import { fromPaise, lineTotal, minAdvance, money, qtyText, toPaise } from "@/lib/format";
import { pick, unitFor } from "@/lib/i18n";

import type { Pincode } from "@/lib/types";

type Last = { contact_name: string; contact_phone: string; address: string; landmark: string; pincode: string; buyer_gstin: string };

function Choice({ name, value, checked, onPick, title, text, price }: { name: string; value: string; checked: boolean; onPick: () => void; title: string; text: string; price?: string }) {
  return (
    <label className={`flex items-start gap-3 rounded-md border-2 p-3.5 ${checked ? "border-white bg-deep" : "border-line"}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onPick} className="mt-0.5" />
      <span className="flex-1"><b className="block">{title}</b>{text}</span>{price && <span className="rate">{price}</span>}
    </label>
  );
}

export function CheckoutForm({ supplierId, percent, pincodes, open, last }: { supplierId: string; percent: number; pincodes: Pincode[]; open: boolean; last: Last }) {
  const { t, l } = useT(), router = useRouter(), toast = useToast();
  const lines = useCart(), { offers, failed, reload } = useOffers(lines.map((x) => x.offerId));
  const [speed, setSpeed] = useState<"normal" | "urgent">("normal"), [mode, setMode] = useState<"full" | "cod">("full");
  const [advance, setAdvance] = useState<string | null>(null), [leaving, setLeaving] = useState(false), [pin, setPin] = useState(last.pincode);
  const area = pincodes.find((p) => p.pincode === pin);
  const key = useRef<{ sig: string; id: string }>(undefined);

  if (leaving) return <p role="status" className="text-lg">{t("opening_payment")}</p>;
  if (!open) return <ErrorBox>{t("err_ORDERS_CLOSED")}</ErrorBox>;
  if (failed && !offers) return <><ErrorBox>{t("err_OFFLINE")}</ErrorBox><button type="button" className="btn mt-4" onClick={reload}>{t("try_again")}</button></>;
  if (!offers && lines.length) return <p role="status">{t("loading")}</p>;
  const mine = lines.flatMap((x) => { const o = offers?.find((y) => y.id === x.offerId && y.supplier_id === supplierId && y.in_stock); return o ? [{ ...x, o }] : []; });
  if (!mine.length) return <div className="panel py-9"><p className="text-lg">{t("err_EMPTY_CART")}</p><Link href="/cart" className="btn btn-main mt-4">{t("open_cart")}</Link></div>;

  const s = mine[0].o, urgent = speed === "urgent" && s.offers_urgent;
  const items = mine.reduce((n, x) => n + lineTotal(x.qty, x.o.sell_price), 0), fee = s.delivery_fee + (urgent ? s.urgent_fee : 0), total = items + fee;
  const least = minAdvance(total, percent), typed = advance === null ? least : (toPaise(advance) ?? 0), payNow = mode === "full" ? total : typed;

  const submit = (fd: FormData) => {
    const body = {
      ...Object.fromEntries(["contact_name", "contact_phone", "address", "landmark", "pincode", "note", "buyer_gstin"].map((k) => [k, String(fd.get(k) ?? "")])),
      supplier_id: supplierId, items: mine.map((x) => ({ offer_id: x.offerId, qty: x.qty })), expected_total: total,
      payment_mode: mode, delivery_type: urgent ? "urgent" : "normal", pay_now: mode === "full" ? fromPaise(total) : (advance ?? fromPaise(least)),
    };
    // The same details pressed twice give the same order; changed details give a new one.
    const sig = JSON.stringify(body);
    if (key.current?.sig !== sig) key.current = { sig, id: crypto.randomUUID() };
    return placeOrder({ ...body, idempotency_key: key.current.id }).then((r) => { if (!r.ok) reload(); return r; });
  };
  const done = async (data: unknown) => {
    const { orderId, checkout } = data as { orderId: string; checkout: Checkout | null };
    setLeaving(true);
    cart.remove(mine.map((x) => x.offerId));
    try {
      const paid = checkout && (await openRazorpay(checkout, t("order_no", { no: checkout.orderNo })));
      if (paid) { const r = await finishPayment(paid); toast(r.ok ? (r.message ?? "") : r.error); }
    } catch { toast(t("err_PAYMENT_OPEN")); }
    router.replace(`/orders/${orderId}`);
  };

  return (
    <ActionForm action={submit} onDone={done} className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
      <div className="space-y-6">
        <section className="panel space-y-4">
          <h2>{t("deliver_to")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="contact_name" label={t("f_contact_name")} defaultValue={last.contact_name} autoComplete="name" />
            <Field name="contact_phone" label={t("f_contact_phone")} defaultValue={last.contact_phone} type="tel" inputMode="tel" autoComplete="tel-national" />
          </div>
          <Area name="address" label={t("f_address")} defaultValue={last.address} autoComplete="street-address" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="landmark" label={t("f_landmark")} defaultValue={last.landmark} />
            <Field name="pincode" label={t("f_pincode")} defaultValue={last.pincode} inputMode="numeric" maxLength={6} autoComplete="postal-code" list="pins" hint={area ? t("pin_ok", { area: pick(l, area.area_name, area.area_name_hi) || t("raipur") }) : t("pincode_hint")} onChange={(e) => setPin(e.target.value.trim())} />
            <datalist id="pins">{pincodes.map((p) => <option key={p.pincode} value={p.pincode}>{pick(l, p.area_name, p.area_name_hi)}</option>)}</datalist>
          </div>
          {/^\d{6}$/.test(pin) && !area && <ErrorBox>{t("err_OUT_OF_AREA")}</ErrorBox>}
          <Field name="note" label={t("f_note")} />
          <details><summary className="font-semibold">{t("need_gst_bill")}</summary><Field className="mt-3" name="buyer_gstin" label={t("f_buyer_gstin")} defaultValue={last.buyer_gstin} maxLength={15} autoCapitalize="characters" /></details>
        </section>
        <fieldset className="panel space-y-3"><legend className="float-left mb-3 w-full text-2xl font-bold [font-stretch:85%]">{t("delivery_speed")}</legend><div className="clear-both" />
          <Choice name="speed" value="normal" checked={!urgent} onPick={() => setSpeed("normal")} title={t("normal")} text={t("within_h", { h: s.normal_hours })} price={s.delivery_fee ? money(s.delivery_fee) : t("free")} />
          {s.offers_urgent ? <Choice name="speed" value="urgent" checked={urgent} onPick={() => setSpeed("urgent")} title={t("urgent")} text={t("within_h", { h: s.urgent_hours })} price={money(s.delivery_fee + s.urgent_fee)} /> : <p>{t("no_urgent")}</p>}
        </fieldset>
        <fieldset className="panel space-y-3"><legend className="float-left mb-3 w-full text-2xl font-bold [font-stretch:85%]">{t("how_pay")}</legend><div className="clear-both" />
          <Choice name="mode" value="full" checked={mode === "full"} onPick={() => setMode("full")} title={t("mode_full")} text={t("mode_full_text")} price={money(total)} />
          <Choice name="mode" value="cod" checked={mode === "cod"} onPick={() => setMode("cod")} title={t("mode_cod")} text={t("mode_cod_text", { p: percent, a: money(least) })} />
          {mode === "cod" && <Field name="pay_now" label={t("f_advance")} value={advance ?? fromPaise(least)} onChange={(e) => setAdvance(e.target.value)} inputMode="decimal" hint={t("advance_hint", { a: money(least), rest: money(Math.max(total - typed, 0)) })} />}
        </fieldset>
      </div>
      <aside className="panel border-2 border-white lg:sticky lg:top-24">
        <h2>{pick(l, s.supplier_name, s.supplier_name_hi)}</h2>
        <ul className="rows mt-1">{mine.map((x) => <li key={x.offerId} className="flex justify-between gap-3 py-2.5"><span>{pick(l, x.o.name_en, x.o.name_hi)}<span className="num block">{qtyText(x.qty)} {unitFor(t, x.o.unit, x.qty)} × {money(x.o.sell_price)}</span></span><span className="rate">{money(lineTotal(x.qty, x.o.sell_price))}</span></li>)}</ul>
        <dl className="border-t-2 border-white pt-2">
          <div className="flex justify-between"><dt>{t("delivery")}</dt><dd className="rate">{fee ? money(fee) : t("free")}</dd></div>
          <div className="flex justify-between text-xl font-bold"><dt>{t("total")}</dt><dd className="rate">{money(total)}</dd></div>
          {mode === "cod" && <div className="flex justify-between"><dt>{t("cash_at_delivery")}</dt><dd className="rate">{money(Math.max(total - typed, 0))}</dd></div>}
        </dl>
        <Submit className="btn btn-main mt-4 w-full text-lg">{t("pay_amount", { a: money(payNow) })}</Submit>
        <p className="mt-3">{t("agree_line")} <Link href="/legal/terms" className="link">{t("legal_terms")}</Link>, <Link href="/legal/refunds" className="link">{t("legal_refunds")}</Link>.</p>
      </aside>
    </ActionForm>
  );
}
