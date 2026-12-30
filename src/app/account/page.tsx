import Link from "next/link";
import { redirect } from "next/navigation";
import { changePassword, updateAccount } from "@/app/actions/auth";
import { ActionForm, Field, Submit } from "@/components/form";
import { InstallHint, PushToggle, SignOut } from "@/components/pwa";
import { Page } from "@/components/ui";
import { getProfile } from "@/lib/auth";
import { env } from "@/lib/env";
import { getT } from "@/lib/locale";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_account") });
export default async function Account() {
  const [me, { t }] = await Promise.all([getProfile(), getT()]);
  if (!me) redirect("/login?next=/account");
  return (
    <Page title={t("nav_account")} wide={false}>
      <div className="space-y-6">
        <section className="panel"><h2 className="mb-3">{t("your_details")}</h2><ActionForm action={updateAccount}><Field name="full_name" label={t("f_name")} defaultValue={me.full_name} autoComplete="name" /><Field name="email" type="email" label={t("f_email_optional")} hint={t("email_hint")} defaultValue={me.email ?? ""} autoComplete="email" /><p className="num">{t("f_phone")}: <b>+91 {me.phone}</b></p><Submit className="btn">{t("save")}</Submit></ActionForm></section>
        {me.role === "customer" && <section className="panel"><h2>{t("my_sites")}</h2><p className="mt-1 mb-3">{t("my_sites_help")}</p><Link href="/sites" className="btn">{t("open_sites")}</Link></section>}
        {me.role === "customer" && <section className="panel"><h2 className="mb-2">{t("my_tools")}</h2><ul className="rows">{([["/spending", "spend_title", "spend_help"], ["/bulk", "bulk_title", "bulk_help_short"], ["/alerts", "alerts_title", "alerts_help"], ["/calculator", "calc_title", "calc_help_short"]] as const).map(([h, k, d]) => <li key={h}><Link href={h} className="-mx-2 block rounded-md px-2 py-3 hover:bg-lift"><b className="link">{t(k)}</b><span className="block">{t(d)}</span></Link></li>)}</ul></section>}
        <section className="panel"><h2 className="mb-3">{t("notifications")}</h2><PushToggle publicKey={env.vapid.publicKey} />{!env.vapid.publicKey && <p>{t("push_not_set")}</p>}</section>
        <section className="panel"><h2 className="mb-3">{t("change_password")}</h2><ActionForm action={changePassword} resetOnDone><Field name="current" type="password" label={t("f_current_password")} autoComplete="current-password" /><Field name="password" type="password" label={t("f_new_password")} hint={t("password_hint")} autoComplete="new-password" /><Submit className="btn">{t("change_password")}</Submit></ActionForm></section>
        <InstallHint />
        <SignOut />
      </div>
    </Page>
  );
}
