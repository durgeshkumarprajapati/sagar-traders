import { CartView } from "./view";
import { Page } from "@/components/ui";
import { getT } from "@/lib/locale";
export const generateMetadata = async () => ({ title: (await getT()).t("nav_cart") });
export default async function CartPage() {
  const { t } = await getT();
  return <Page title={t("nav_cart")}><CartView /></Page>;
}
