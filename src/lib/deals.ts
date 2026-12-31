import { money, todayIST } from "./format";
import type { T } from "./i18n";
import type { OfferCode, Settings } from "./types";

/** The offers running today, in words. The amounts always come from the admin's settings, so the terms can never disagree with checkout. */
export function liveDeals(s: Settings, t: T, today = todayIST()): { code: OfferCode; title: string; text: string; amount: string; when: string; what: string }[] {
  if (s.offers_until && s.offers_until < today) return [];
  const first = { a: money(s.offer_first_max) }, big = { m: money(s.offer_big_min), a: money(s.offer_big_max) }, loyal = { n: s.offer_loyal_orders, a: money(s.offer_loyal_off), m: money(s.offer_loyal_min) };
  return [
    ...(s.offer_first_on && s.offer_first_max ? [{ code: "first" as const, title: t("deal_first", first), text: t("deal_first_text", first), amount: first.a, when: t("tick_first"), what: t("tick_first_what") }] : []),
    ...(s.offer_big_on && s.offer_big_max ? [{ code: "big" as const, title: t("deal_big", big), text: t("deal_big_text", big), amount: big.a, when: t("tick_big", big), what: t("tick_big_what") }] : []),
    ...(s.offer_loyal_on && s.offer_loyal_off ? [{ code: "loyal" as const, title: t("deal_loyal", loyal), text: t("deal_loyal_text", loyal), amount: loyal.a, when: t("tick_loyal", loyal), what: t("tick_loyal_what", loyal) }] : []),
  ];
}

/** Part of a discount that belongs to the delivery charge. The first two offers are for delivery, the third is for the whole order. */
export const offDelivery = (code: string | undefined, discount: number) => (code === "first" || code === "big" ? discount : 0);
