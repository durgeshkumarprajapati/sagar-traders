import type { T } from "./i18n";
import type { Locale, OrderRow } from "./types";

/** The day the client asked for, such as "Thu, 31 Dec, morning (8 am to 12 pm)". Empty when it is as soon as possible. */
export const deliverText = (o: Pick<OrderRow, "deliver_on" | "deliver_slot">, t: T, l: Locale) => (o.deliver_on
  ? [new Intl.DateTimeFormat(l === "hi" ? "hi-IN-u-nu-latn" : "en-IN", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(o.deliver_on)), o.deliver_slot && t(`slot_${o.deliver_slot}`)].filter(Boolean).join(", ") : "");
