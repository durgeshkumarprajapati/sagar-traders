import { dateTime, money } from "@/lib/format";
import type { Key, T } from "@/lib/i18n";
import type { Locale, Settlement } from "@/lib/types";
export function SettlementTable({ rows, names, t, l }: { rows: Settlement[]; names?: Map<string, string>; t: T; l: Locale }) {
  return (
    <div className="panel overflow-x-auto p-0"><table className="table"><thead><tr><th>{t("date")}</th>{names && <th>{t("supplier")}</th>}<th className="r">{t("nav_orders")}</th><th className="r">{t("cash_held")}</th><th className="r">{t("paid")}</th><th>{t("f_method")}</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.id}><td className="num">{dateTime(r.created_at, l)}</td>{names && <td data-l={t("supplier")}>{names.get(r.supplier_id)}</td>}<td data-l={t("nav_orders")} className="r num">{r.order_count}</td><td data-l={t("cash_held")} className="r num">{money(r.cash_with_supplier)}</td><td data-l={t("paid")} className="r rate">{money(r.net_amount)}</td><td data-l={t("f_method")}>{t(`m_${r.method}` as Key)}{r.reference && <span className="block break-all">{r.reference}</span>}{r.note && <span className="block">{r.note}</span>}</td></tr>)}</tbody></table></div>
  );
}
