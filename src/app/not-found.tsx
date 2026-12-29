import Link from "next/link";
import { getT } from "@/lib/locale";

export default async function NotFound() {
  const { t } = await getT();
  return <div className="mx-auto max-w-2xl px-4 py-16"><h1>{t("nf_title")}</h1><p className="mt-3">{t("nf_text")}</p><Link href="/" className="btn btn-main mt-5">{t("nav_home")}</Link></div>;
}
