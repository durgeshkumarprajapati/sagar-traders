import { redirect } from "next/navigation";
import { SignupForm } from "@/components/auth-forms";
import { Page } from "@/components/ui";
import { getProfile, homeFor } from "@/lib/auth";
import { live } from "@/lib/env";
import { getT } from "@/lib/locale";

export const generateMetadata = async () => ({ title: (await getT()).t("make_account") });
export default async function AuthPage({ searchParams }: PageProps<"/signup">) {
  const [me, { t }, sp] = await Promise.all([getProfile(), getT(), searchParams]);
  if (me) redirect(homeFor(me.role));
  return <Page title={t("make_account")} wide={false}><div className="panel max-w-md"><SignupForm next={typeof sp.next === "string" ? sp.next : ""} resets={live.mail()} /></div></Page>;
}
