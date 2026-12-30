import type { T } from "@/lib/i18n";
import type { BulkRequest } from "@/lib/types";

/** Where a request stands, in a few words for the client. */
export const bulkState = (r: Pick<BulkRequest, "order_id" | "status" | "quotes_shared">, t: T) =>
  r.order_id ? t("bulk_ordered") : r.status === "closed" ? t("bulk_closed") : r.quotes_shared ? t("bulk_prices", { n: r.quotes_shared }) : t("bulk_waiting_price");
