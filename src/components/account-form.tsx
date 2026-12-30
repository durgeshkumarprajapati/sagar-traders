"use client";
import { useState } from "react";
import { updateAccount } from "@/app/actions/auth";
import { ActionForm, Field, Submit } from "./form";
import { useT } from "./i18n";

/** Name and email. The email can bring a forgotten password back, so changing it needs the password. */
export function AccountForm({ name, email, phone, resets }: { name: string; email: string; phone: string; resets: boolean }) {
  const { t } = useT(), [typed, setTyped] = useState(email), changed = typed.trim().toLowerCase() !== email;
  return (
    <ActionForm action={updateAccount}>
      <Field name="full_name" label={t("f_name")} defaultValue={name} autoComplete="name" />
      <Field name="email" type="email" label={t(resets ? "f_email" : "f_email_optional")} hint={t(resets ? "email_hint_reset" : "email_hint")} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="email" />
      {changed && <Field name="current" type="password" label={t("f_current_password")} hint={t("email_needs_password")} autoComplete="current-password" />}
      <p className="num">{t("f_phone")}: <b>+91 {phone}</b></p><Submit className="btn">{t("save")}</Submit>
    </ActionForm>
  );
}
