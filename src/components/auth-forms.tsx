"use client";
import Link from "next/link";
import { useState } from "react";
import { login, loginWithCode, resetPassword, signup } from "@/app/actions/auth";
import { ActionForm, Field, Submit } from "./form";
import { useT } from "./i18n";

const phone = { name: "phone", type: "tel", inputMode: "tel", autoComplete: "tel-national", placeholder: "98765 43210" } as const;
type By = "mail" | "sms" | "whatsapp";
const Code = ({ by }: { by?: By }) => { const { t } = useT(); return <Field name="code" label={t("f_code")} hint={t(by === "mail" ? "code_hint_mail" : by === "sms" ? "code_hint_sms" : "code_hint")} inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus />; };

export function LoginForm({ next, codes }: { next: string; codes: boolean }) {
  const { t } = useT(), [byCode, setByCode] = useState(codes), [sent, setSent] = useState(false);
  return (
    <>
      {byCode ? (
        <ActionForm key="code" action={loginWithCode} onDone={(d) => (d as { needCode?: boolean })?.needCode && setSent(true)}>
          <input type="hidden" name="next" value={next} />
          <Field {...phone} label={t("f_phone")} />
          {sent && <Code />}
          <Submit className="btn btn-main w-full">{t(sent ? "sign_in" : "send_wa_code")}</Submit>
        </ActionForm>
      ) : (
        <ActionForm key="password" action={login}>
          <input type="hidden" name="next" value={next} />
          <Field name="login" label={t("f_login")} autoComplete="username" autoCapitalize="none" spellCheck={false} />
          <Field name="password" type="password" label={t("f_password")} autoComplete="current-password" />
          <Submit className="btn btn-main w-full">{t("sign_in")}</Submit>
        </ActionForm>
      )}
      {codes && <button type="button" className="btn mt-3 w-full" onClick={() => { setByCode(!byCode); setSent(false); }}>{t(byCode ? "use_password" : "use_code")}</button>}
      <p className="mt-4 flex flex-wrap justify-between gap-3"><Link className="link" href={`/signup${next ? `?next=${encodeURIComponent(next)}` : ""}`}>{t("make_account")}</Link><Link className="link" href="/forgot">{t("forgot")}</Link></p>
    </>
  );
}
export function SignupForm({ next, resets }: { next: string; resets: boolean }) {
  const { t } = useT(), [code, setCode] = useState(false);
  return (
    <ActionForm action={signup} onDone={(d) => (d as { needCode?: boolean })?.needCode && setCode(true)}>
      <input type="hidden" name="next" value={next} />
      <Field name="full_name" label={t("f_name")} autoComplete="name" />
      <Field {...phone} label={t("f_phone")} hint={t("phone_hint")} />
      <Field name="email" type="email" label={t(resets ? "f_email_wanted" : "f_email_optional")} hint={resets ? t("email_hint_signup") : undefined} autoComplete="email" />
      <Field name="password" type="password" label={t("f_password")} hint={t("password_hint")} autoComplete="new-password" />
      <label className="flex items-start gap-3"><input type="checkbox" name="agree" defaultChecked className="mt-0.5" /><span>{t("agree_signup")} <Link className="link" href="/legal/terms" target="_blank">{t("legal_terms")}</Link>, <Link className="link" href="/legal/privacy" target="_blank">{t("legal_privacy")}</Link></span></label>
      {code && <Code />}
      <Submit className="btn btn-main w-full">{t("make_account")}</Submit>
      <p>{t("have_account")} <Link className="link" href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}>{t("sign_in")}</Link></p>
    </ActionForm>
  );
}
export function ResetForm({ first, call }: { first: By; call: string }) {
  const { t } = useT(), [by, setBy] = useState<By | null>(null);
  return (
    <>
      <ActionForm action={resetPassword} onDone={(d) => { const x = d as { needCode?: boolean; by?: By } | undefined; if (x?.needCode) setBy(x.by ?? first); }}>
        <Field name="login" label={t("f_login")} autoComplete="username" autoCapitalize="none" spellCheck={false} hint={by ? undefined : t(first === "mail" ? "reset_help_mail" : first === "sms" ? "reset_help_sms" : "reset_help_wa")} />
        {by && <><Code by={by} /><Field name="password" type="password" label={t("f_new_password")} hint={t("password_hint")} autoComplete="new-password" /></>}
        <Submit className="btn btn-main w-full">{t(by ? "change_password" : "send_code")}</Submit>
        {by && <button type="button" className="btn w-full" onClick={() => setBy(null)}>{t("new_code")}</button>}
      </ActionForm>
      {call && <p className="mt-4">{t("reset_no_email")} <a className="link num font-semibold" href={`tel:+91${call}`}>+91 {call}</a></p>}
    </>
  );
}
