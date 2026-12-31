"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { finishPayment, placeOrder, type Checkout } from "@/app/actions/orders";
import { cart, useCart } from "@/components/cart-store";
import { saveSite } from "@/app/actions/sites";
import { ActionForm, Area, ErrorBox, Field, Select, Submit } from "@/components/form";
import { useT } from "@/components/i18n";
import { openRazorpay } from "@/components/pay";
import { useToast } from "@/components/toast";
import { useDeal } from "@/components/use-deal";
import { useOffers } from "@/components/use-offers";
import { deliverText } from "@/lib/deliver";
import { firstDay, fromPaise, lineTotal, minAdvance, money, qtyText, toPaise, todayIST } from "@/lib/format";
import { addDays } from "@/lib/period";
import { pick, unitFor } from "@/lib/i18n";

import type { Pincode, PublicOffer, Site, Slot } from "@/lib/types";

/** An agreed bulk price. It is bought alone, for the PIN code the supplier quoted for, and the cart is left as it is. */
type Bulk = { quoteId: string; qty: number; pincode: string; offer: PublicOffer };
type Last = { contact_name: string; contact_phone: string; address: string; landmark: string; pincode: string; buyer_gstin: string };

function Choice({ name, value, checked, onPick, title, text, price }: { name: string; value: string; checked: boolean; onPick: () => void; title: string; text: string; price?: string }) {
  return (
    <label className={`flex items-start gap-3 rounded-md border-2 p-3.5 ${checked ? "border-white bg-deep" : "border-line"}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onPick} className="mt-0.5" />
      <span className="flex-1"><b className="block">{title}</b>{text}</span>{price && <span className="rate">{price}</span>}
    </label>
  );
}

export function CheckoutForm({ supplierId, percent, pincodes, sites, open, last, bulk }: { bulk?: Bulk; supplierId: string; percent: number; pincodes: Pincode[]; sites: Site[]; open: boolean; last: Last }) {
  const { t, l } = useT(), router = useRouter(), toast = useToast();
  const inCart = useCart(), lines = bulk ? [] : inCart, { offers, failed, reload } = useOffers(lines.map((x) => x.offerId));
  const [speed, setSpeed] = useState<"normal" | "urgent">("normal"), [mode, setMode] = useState<"full" | "cod">("full");
  const [advance, setAdvance] = useState<string | null>(null), [leaving, setLeaving] = useState(false), [pin, setPin] = useState(last.pincode);
  const [siteId, setSiteId] = useState(() => sites.find((x) => x.address === last.address && x.pincode === last.pincode)?.id ?? ""), [keep, setKeep] = useState(false);
  const [later, setLater] = useState(false), [day, setDay] = useState(""), [slot, setSlot] = useState<Slot>("");
  const site = sites.find((x) => x.id === siteId), to = site ?? (siteId === "new" ? { ...last, address: "", landmark: "", pincode: bulk?.pincode ?? "" } : last);
  const area = pincodes.find((p) => p.pincode === pin);
  const [typedAt, setTypedAt] = useState<{ phone: string; address: string } | null>(null); // the address as typed, for the first-order offer
  const buying = bulk || !offers ? [] : lines.filter((x) => offers.some((y) => y.id === x.offerId && y.supplier_id === supplierId && y.in_stock)), rush = speed === "urgent" && !!offers?.find((y) => y.supplier_id === supplierId)?.offers_urgent;
  const { deal, checking, again } = useDeal(buying.length && !leaving ? JSON.stringify({ supplier_id: supplierId, items: buying.map((x) => ({ offer_id: x.offerId, qty: x.qty })), delivery_type: rush ? "urgent" : "normal", contact_phone: typedAt?.phone ?? to.contact_phone, address: typedAt?.address ?? to.address, pincode: pin }) : "");
  const key = useRef<{ sig: string; id: string }>(undefined);

  if (leaving) return <p role="status" className="text-lg">{t("opening_payment")}</p>;
  if (!open) return <ErrorBox>{t("err_ORDERS_CLOSED")}</ErrorBox>;
  if (failed && !offers) return <><ErrorBox>{t("err_OFFLINE")}</ErrorBox><button type="button" className="btn mt-4" onClick={reload}>{t("try_again")}</button></>;
  if (!offers && lines.length) return <p role="status">{t("loading")}</p>;
  const mine = bulk ? [{ offerId: bulk.offer.id, qty: bulk.qty, o: bulk.offer }] : lines.flatMap((x) => { const o = offers?.find((y) => y.id === x.offerId && y.supplier_id === supplierId && y.in_stock); return o ? [{ ...x, o }] : []; });
  const shut = offers?.find((o) => o.supplier_id === supplierId && o.supplier_closed);
  if (!mine.length && shut) return <><ErrorBox>{t("cart_closed", { name: pick(l, shut.supplier_name, shut.supplier_name_hi) })}</ErrorBox><Link href="/cart" className="btn btn-main mt-4">{t("open_cart")}</Link></>;
  if (!mine.length) return <div className="panel py-9"><p className="text-lg">{t("err_EMPTY_CART")}</p><Link href="/cart" className="btn btn-main mt-4">{t("open_cart")}</Link></div>;

  const s = mine[0].o, urgent = speed === "urgent" && s.offers_urgent;
  const items = mine.reduce((n, x) => n + lineTotal(x.qty, x.o.sell_price), 0), fee = s.delivery_fee + (urgent ? s.urgent_fee : 0), off = bulk ? 0 : (deal?.amount ?? 0), total = items + fee - off;
  const first = firstDay(s.normal_hours), lastDay = addDays(todayIST(), 30), pickDay = later && !urgent && first <= lastDay;
  const least = minAdvance(total, percent), typed = advance === null ? least : (toPaise(advance) ?? 0), payNow = mode === "full" ? total : typed;

  const submit = (fd: FormData) => {
    const body = {
      ...Object.fromEntries(["contact_name", "contact_phone", "address", "landmark", "pincode", "note", "buyer_gstin"].map((k) => [k, String(fd.get(k) ?? "")])),
      supplier_id: supplierId, items: mine.map((x) => ({ offer_id: x.offerId, qty: x.qty })), expected_total: total, ...(!bulk && { expected_discount: off }),
      payment_mode: mode, delivery_type: urgent ? "urgent" : "normal", pay_now: mode === "full" ? fromPaise(total) : (advance ?? fromPaise(least)),
      deliver_on: pickDay ? day || "-" : "", deliver_slot: pickDay ? slot : "", ...(bulk && { quote_id: bulk.quoteId }), ...(site && { site_id: site.id }),
    };
    // The same details pressed twice give the same order; changed details give a new one.
    const sig = JSON.stringify(body);
    if (key.current?.sig !== sig) key.current = { sig, id: crypto.randomUUID() };
    return placeOrder({ ...body, idempotency_key: key.current.id }).then(async (r) => {
      if (!r.ok) { if (bulk) router.refresh(); else { reload(); again(); } }
      else if (keep && !site) await saveSite("new", fd).catch(() => null); // the order matters more: a site that could not be saved never stops it
      return r;
    });
  };
  const done = async (data: unknown) => {
    const { orderId, checkout } = data as { orderId: string; checkout: Checkout | null };
    setLeaving(true);
    if (!bulk) cart.remove(mine.map((x) => x.offerId));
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
          {sites.length > 0 && <Select name="site" label={t("saved_site")} value={siteId} onChange={(e) => { const id = e.target.value; setSiteId(id); setTypedAt(null); setPin(sites.find((x) => x.id === id)?.pincode ?? bulk?.pincode ?? ""); }}>
            {siteId === "" && <option value="">{t("last_address")}</option>}{sites.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}<option value="new">{t("other_address")}</option></Select>}
          <div key={siteId} className="space-y-4" onBlur={(e) => { const at = (n: string) => e.currentTarget.querySelector<HTMLInputElement>(`[name=${n}]`)?.value ?? ""; setTypedAt({ phone: at("contact_phone"), address: at("address") }); }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="contact_name" label={t("f_contact_name")} defaultValue={to.contact_name} autoComplete="name" />
            <Field name="contact_phone" label={t("f_contact_phone")} defaultValue={to.contact_phone} type="tel" inputMode="tel" autoComplete="tel-national" />
          </div>
          <Area name="address" label={t("f_address")} defaultValue={to.address} autoComplete="street-address" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="landmark" label={t("f_landmark")} defaultValue={to.landmark} />
            <Field name="pincode" label={t("f_pincode")} defaultValue={to.pincode} inputMode="numeric" maxLength={6} autoComplete="postal-code" list="pins" readOnly={!!bulk} hint={bulk ? t("bulk_pin_hint") : area ? t("pin_ok", { area: pick(l, area.area_name, area.area_name_hi) || t("raipur") }) : t("pincode_hint")} onChange={(e) => setPin(e.target.value.trim())} />
            <datalist id="pins">{pincodes.map((p) => <option key={p.pincode} value={p.pincode}>{pick(l, p.area_name, p.area_name_hi)}</option>)}</datalist>
          </div>
          </div>
          {/^\d{6}$/.test(pin) && !area && <ErrorBox>{t("err_OUT_OF_AREA")}</ErrorBox>}
          {!site && <div><label className="flex items-center gap-3 py-1 font-semibold"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />{t("save_site")}</label>
            {keep && <Field className="mt-2" name="label" label={t("f_site_name")} placeholder={t("site_name_example")} maxLength={40} autoComplete="off" />}</div>}
          <Field name="note" label={t("f_note")} />
          <details><summary className="font-semibold">{t("need_gst_bill")}</summary><Field className="mt-3" name="buyer_gstin" label={t("f_buyer_gstin")} defaultValue={last.buyer_gstin} maxLength={15} autoCapitalize="characters" /></details>
        </section>
        <fieldset className="panel space-y-3"><legend className="float-left mb-3 w-full text-2xl font-bold [font-stretch:85%]">{t("delivery_speed")}</legend><div className="clear-both" />
          <Choice name="speed" value="normal" checked={!urgent} onPick={() => setSpeed("normal")} title={t("normal")} text={t("within_h", { h: s.normal_hours })} price={s.delivery_fee ? money(s.delivery_fee) : t("free")} />
          {s.offers_urgent ? <Choice name="speed" value="urgent" checked={urgent} onPick={() => setSpeed("urgent")} title={t("urgent")} text={t("within_h", { h: s.urgent_hours })} price={money(s.delivery_fee + s.urgent_fee)} /> : <p>{t("no_urgent")}</p>}
          {!urgent && first <= lastDay && <div className="border-t border-line pt-3">
            <label className="flex items-center gap-3 py-1 font-semibold"><input type="checkbox" checked={later} onChange={(e) => setLater(e.target.checked)} />{t("choose_day")}</label>
            {later && <div className="mt-2 grid gap-4 sm:grid-cols-2"><Field name="deliver_on" type="date" label={t("f_day")} hint={t("day_hint", { d: deliverText({ deliver_on: first, deliver_slot: "" }, t, l) })} min={first} max={lastDay} value={day} onChange={(e) => setDay(e.target.value)} />
              <Select name="deliver_slot" label={t("f_slot")} value={slot} onChange={(e) => setSlot(e.target.value as Slot)}><option value="">{t("slot_any")}</option>{(["morning", "afternoon", "evening"] as const).map((x) => <option key={x} value={x}>{t(`slot_${x}`)}</option>)}</Select></div>}
          </div>}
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
          {off > 0 && deal?.code && <div className="flex justify-between gap-3 font-semibold"><dt>{t(`off_${deal.code}`)}</dt><dd className="rate">{money(-off)}</dd></div>}
          <div className="flex justify-between text-xl font-bold"><dt>{t("total")}</dt><dd className="rate">{money(total)}</dd></div>
          {mode === "cod" && <div className="flex justify-between"><dt>{t("cash_at_delivery")}</dt><dd className="rate">{money(Math.max(total - typed, 0))}</dd></div>}
        </dl>
        <div aria-live="polite">{checking ? <p className="mt-3">{t("deal_checking")}</p> : deal && <>
          {deal.note && <p className="mt-3">{t(deal.note === "held" ? "deal_held" : "deal_none")}</p>}
          {deal.more > 0 && deal.more_off > off && <p className="mt-3 rounded-md border-2 border-white p-3 font-semibold">{t("deal_more", { m: money(deal.more), a: money(deal.more_off) })}</p>}</>}</div>
        {pickDay && day && <p className="mt-3 font-semibold">{t("deliver_on", { d: deliverText({ deliver_on: day, deliver_slot: slot }, t, l) })}</p>}
        <Submit className="btn btn-main mt-4 w-full text-lg">{t("pay_amount", { a: money(payNow) })}</Submit>
        <p className="mt-3">{t("agree_line")} <Link href="/legal/terms" className="link">{t("legal_terms")}</Link>, <Link href="/legal/refunds" className="link">{t("legal_refunds")}</Link>, <Link href="/legal/delivery" className="link">{t("legal_delivery")}</Link>{off > 0 && <>, <Link href="/legal/offers" className="link">{t("legal_offers")}</Link></>}.</p>
      </aside>
    </ActionForm>
  );
}
