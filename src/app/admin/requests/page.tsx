import { RequestForm } from "./form";
import { MaterialArt } from "@/components/icons";
import { AutoRefresh } from "@/components/auto-refresh";
import { Empty, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { dateTime, money, qtyText } from "@/lib/format";
import { pick, unitFor, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { getCategories, getSettings } from "@/lib/settings";
import type { Material, OfferRequest } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_requests") });
export default async function Requests() {
  await requireRole("admin", "/admin/requests");
  const { t, l } = await getT();
  const [open, past, materials, cats, s] = await Promise.all([
    run<OfferRequest[]>(db().from("offer_request_list").select("*").eq("status", "pending").order("created_at").limit(100)),
    run<OfferRequest[]>(db().from("offer_request_list").select("*").in("status", ["approved", "rejected"]).order("decided_at", { ascending: false }).limit(30)),
    run<Material[]>(db().from("materials").select("id,name_en,name_hi,unit,image_url").eq("is_active", true).order("name_en").limit(1000)), getCategories(), getSettings()]);
  const categories = cats.map((c) => ({ id: c.id, name: pick(l, c.name_en, c.name_hi) }));
  const kind = (r: OfferRequest): Key => (r.old_rate === r.supplier_rate && r.sent_image_url ? "kind_photo" : r.old_rate ? "kind_change" : r.material_id ? "kind_listed" : "kind_new");
  return (
    <Page title={t("nav_requests")}>
      <AutoRefresh /><p className="-mt-3 mb-5 max-w-prose">{t("requests_help")}</p>
      {!open.length && <Empty text={t("no_requests")} />}
      <ul className="space-y-5">{open.map((r) => { const unit = t(`u_${r.unit}` as Key); return (
        <li key={r.id} className="panel">
          <div className="flex flex-wrap items-start gap-4">
            <MaterialArt slug={r.category_slug ?? ""} src={r.image_url} className="size-16" />
            <div className="min-w-48 flex-1"><h2 className="flex flex-wrap items-center gap-2">{pick(l, r.name_en, r.name_hi)}<span className="tag tag-solid [font-stretch:100%]">{t(kind(r))}</span></h2>
              <p>{pick(l, r.supplier_name, r.supplier_name_hi)}, <a className="link num" href={`tel:+91${r.supplier_phone}`}>+91 {r.supplier_phone}</a></p>
              <p className="num whitespace-normal">{t("min_order", { q: qtyText(r.min_qty), unit: unitFor(t, r.unit, r.min_qty) })}. {t("sent_on", { d: dateTime(r.created_at, l) })}</p>
              {r.note && <p><b>{t("note")}:</b> {r.note}</p>}</div>
            <div className="sm:text-right"><span className="block">{t("their_rate")}</span><span className="rate text-3xl">{money(r.supplier_rate)}</span> {t("per_unit", { unit })}{r.old_rate && r.old_rate !== r.supplier_rate && <span className="num block">{t("was_rate", { a: money(r.old_rate) })}</span>}</div>
          </div>
          <RequestForm r={{ id: r.id, isNew: !r.material_id, rate: r.supplier_rate, commission: r.current_commission, name_en: r.name_en, name_hi: r.name_hi, brand: r.brand, category_id: r.category_id ?? "", photo: r.sent_image_url, photo_now: r.material_id && r.image_url !== r.sent_image_url ? r.image_url : "" }}
            categories={categories} matches={r.material_id ? [] : materials.filter((m) => m.unit === r.unit).map((m) => ({ id: m.id, name: pick(l, m.name_en, m.name_hi), image: m.image_url }))} feeBp={s.gateway_fee_bp} />
        </li>); })}</ul>
      {past.length > 0 && <section className="mt-10"><h2 className="mb-3">{t("past_requests")}</h2><ul className="rows panel py-0">{past.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span><b>{pick(l, r.name_en, r.name_hi)}</b>, {pick(l, r.supplier_name, r.supplier_name_hi)}, <span className="num">{money(r.supplier_rate)}</span>{r.reason && <span className="block">{t("reason_is", { r: r.reason })}</span>}<span className="num block">{r.decided_at && dateTime(r.decided_at, l)}</span></span><span className={`tag ${r.status === "rejected" ? "border-warn" : "tag-solid"}`}>{t(`rq_${r.status}` as Key)}</span></li>)}</ul></section>}
    </Page>
  );
}
