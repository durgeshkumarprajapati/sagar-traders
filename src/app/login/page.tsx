import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth-forms";
import { Page } from "@/components/ui";
import { getProfile, homeFor } from "@/lib/auth";
import { live } from "@/lib/env";
import { getT } from "@/lib/locale";

export const generateMetadata = async () => ({ title: (await getT()).t("sign_in") });
export default async function AuthPage({ searchParams }: PageProps<"/login">) {
  const [me, { t }, sp] = await Promise.all([getProfile(), getT(), searchParams]);
  if (me) redirect(homeFor(me.role));
  return <Page title={t("sign_in")} wide={false}><div className="panel max-w-md"><LoginForm next={typeof sp.next === "string" ? sp.next : ""} codes={live.whatsapp()} /></div></Page>;
}
