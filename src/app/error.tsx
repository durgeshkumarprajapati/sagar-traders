"use client";
import { useT } from "@/components/i18n";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const { t } = useT();
  return <div className="mx-auto max-w-2xl px-4 py-16"><h1>{t("error_title")}</h1><p className="mt-3 max-w-prose">{t("error_text")}</p><button type="button" className="btn btn-main mt-5" onClick={() => { reset(); location.reload(); }}>{t("try_again")}</button></div>;
}
