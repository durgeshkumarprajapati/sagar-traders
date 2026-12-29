import { getT } from "@/lib/locale";
export default async function Loading() {
  const { t } = await getT();
  return <p role="status" className="mx-auto max-w-6xl px-4 py-16 text-lg">{t("loading")}</p>;
}
