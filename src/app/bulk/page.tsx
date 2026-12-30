import Link from "next/link";
import { askBulk } from "@/app/actions/bulk";
import { ActionForm, Area, Field, Select, Submit } from "@/components/form";
import { AutoRefresh } from "@/components/auto-refresh";
import { Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { dateOnly, qtyText, todayIST } from "@/lib/format";
import { pick, unitFor, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { getCategories } from "@/lib/settings";
import type { BulkRequest, Material } from "@/lib/types";
import { bulkState } from "./state";

export const generateMetadata = async () => ({ title: (await getT()).t("bulk_title") });
export default async function Bulk({ searchParams }: PageProps<"/bulk">) {
  const m = (await searchParams).m, chosen = typeof m === "string" && /^[0-9a-f-]{36}$/.test(m) ? m : "";
  const me = await requireRole("customer", chosen ? `/bulk?m=${chosen}` : "/bulk"), { t, l } = await getT();
  const [list, materials, cats, last] = await Promise.all([
    run<BulkRequest[]>(db().from("bulk_request_list").select("*").eq("customer_id", me.id).order("created_at", { ascending: false }).limit(50)),
    run<Pick<Material, "id" | "name_en" | "name_hi" | "unit" | "category_id">[]>(db().from("materials").select("id,name_en,name_hi,unit,category_id").eq("is_active", true).order("name_en").limit(1000)),
    getCategories(), run<{ pincode: string } | null>(db().from("orders").select("pincode").eq("customer_id", me.id).order("created_at", { ascending: false }).limit(1).maybeSingle())]);
  return (
    <Page title={t("bulk_title")}>
      <AutoRefresh />
      <p className="-mt-3 mb-5 max-w-prose text-lg">{t("bulk_help")}</p>
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-start">
        <section className="panel"><h2 className="mb-3">{t("bulk_ask")}</h2>
          <ActionForm action={askBulk} resetOnDone>
            <Select name="material_id" label={t("f_material")} defaultValue={materials.some((x) => x.id === chosen) ? chosen : ""}><option value="" disabled>{t("choose")}</option>
              {cats.map((c) => { const own = materials.filter((x) => x.category_id === c.id); return own.length > 0 && <optgroup key={c.id} label={pick(l, c.name_en, c.name_hi)}>{own.map((x) => <option key={x.id} value={x.id}>{pick(l, x.name_en, x.name_hi)} ({t(`u_${x.unit}` as Key)})</option>)}</optgroup>; })}</Select>
            <div className="grid gap-4 sm:grid-cols-2"><Field name="qty" label={t("f_bulk_qty")} hint={t("bulk_qty_hint")} inputMode="decimal" maxLength={10} autoComplete="off" /><Field name="pincode" label={t("f_pincode")} hint={t("pincode_hint")} defaultValue={last?.pincode} inputMode="numeric" maxLength={6} autoComplete="postal-code" /></div>
            <Field name="needed_by" type="date" label={t("f_needed_by")} min={todayIST()} />
            <Area name="note" label={t("f_note")} placeholder={t("bulk_note_example")} maxLength={300} />
            <Submit>{t("bulk_send")}</Submit>
          </ActionForm></section>
        <section><h2 className="mb-3">{t("bulk_mine")}</h2>
          {list.length ? <ul className="rows panel py-0">{list.map((r) => <li key={r.id}><Link href={`/bulk/${r.id}`} className="-mx-4 block px-4 py-4 hover:bg-lift">
            <span className="flex flex-wrap items-center gap-2"><b className="text-lg">{pick(l, r.name_en, r.name_hi)}</b><span className={`tag ${r.quotes_shared && !r.order_id ? "tag-solid" : "tag-quiet"}`}>{bulkState(r, t)}</span></span>
            <span className="num block">{qtyText(r.qty)} {unitFor(t, r.unit, r.qty)}, {r.pincode}</span><span className="num block">{dateOnly(r.created_at, l)}</span></Link></li>)}</ul> : <p className="panel">{t("bulk_none")}</p>}</section>
      </div>
    </Page>
  );
}
