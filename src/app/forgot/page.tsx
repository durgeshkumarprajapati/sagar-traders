import { ResetForm } from "@/components/auth-forms";
import { Page } from "@/components/ui";
import { live } from "@/lib/env";
import { getT } from "@/lib/locale";
import { getSettings } from "@/lib/settings";

export const generateMetadata = async () => ({ title: (await getT()).t("forgot") });
export default async function Forgot() {
  const [{ t }, s] = await Promise.all([getT(), getSettings()]);
  return <Page title={t("forgot")} wide={false}><div className="panel max-w-md">{live.mail() || live.sms() || live.whatsapp() ? <ResetForm first={live.mail() ? "mail" : live.sms() ? "sms" : "whatsapp"} call={s.phone} /> : <><p>{t("err_RESET_BY_PHONE")}</p>{s.phone && <a className="btn btn-main mt-4" href={`tel:+91${s.phone}`}>{t("call")} +91 {s.phone}</a>}</>}</div></Page>;
}
