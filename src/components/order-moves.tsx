"use client";
import { useState } from "react";
import { moveOrder } from "@/app/actions/orders";
import { ActionButton, ActionForm, Area, Field, Select, Submit } from "./form";
import { useT } from "./i18n";
import { money } from "@/lib/format";
import type { OrderStatus } from "@/lib/types";

/** The next step for a supplier or the admin. */
export function OrderMoves({ id, status, due, admin }: { id: string; status: OrderStatus; due: number; admin: boolean }) {
  const { t } = useT(), [stop, setStop] = useState(false);
  const canStop = admin ? ["pending_payment", "placed", "accepted", "dispatched", "rejected"].includes(status) : status === "placed";
  if (!canStop && !["accepted", "dispatched"].includes(status)) return null;
  return (
    <section className="panel space-y-4 border-2 border-white">
      <h2>{t("next_step")}</h2>
      {status === "placed" && <><p>{t("accept_text")}</p><ActionButton className="btn btn-main w-full" action={() => moveOrder(id, "accepted")}>{t("accept_order")}</ActionButton></>}
      {status === "accepted" && <><p>{t("dispatch_text")}</p><ActionForm action={(fd) => moveOrder(id, "dispatched", fd)}><Field name="vehicle" label={t("f_vehicle")} placeholder="CG 04 AB 1234" autoCapitalize="characters" autoComplete="off" maxLength={20} /><Field name="driver" label={t("f_driver")} autoComplete="off" /><Field name="driver_phone" label={t("f_driver_phone")} type="tel" inputMode="tel" autoComplete="off" /><Submit className="btn btn-main w-full">{t("mark_dispatched")}</Submit></ActionForm></>}
      {status === "dispatched" && (
        <ActionForm action={(fd) => moveOrder(id, "delivered", fd)}>
          {due > 0 && <p className="text-lg font-bold">{t("collect_cash", { a: money(due) })}</p>}
          {!admin && <Field name="code" label={t("f_delivery_code")} hint={t("ask_code")} inputMode="numeric" maxLength={4} autoComplete="off" />}
          {admin && due > 0 && <Select name="cash_by" label={t("who_has_cash")} defaultValue=""><option value="" disabled>{t("choose")}</option><option value="supplier">{t("cash_with_supplier")}</option><option value="admin">{t("cash_with_us")}</option></Select>}
          <Submit className="btn btn-main w-full">{t("mark_delivered")}</Submit>
        </ActionForm>
      )}
      {canStop && !stop && <button type="button" className="btn w-full" onClick={() => setStop(true)}>{t(admin ? "cancel_order" : "reject_order")}</button>}
      {canStop && stop && <ActionForm action={(fd) => moveOrder(id, admin ? "cancelled" : "rejected", fd)}><Area name="note" label={t("f_reason")} hint={t("reason_hint")} maxLength={300} /><div className="flex flex-wrap gap-2"><Submit>{t(admin ? "cancel_order" : "reject_order")}</Submit><button type="button" className="btn" onClick={() => setStop(false)}>{t("go_back")}</button></div></ActionForm>}
    </section>
  );
}
