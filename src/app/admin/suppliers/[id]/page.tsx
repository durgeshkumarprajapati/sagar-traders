import { notFound } from "next/navigation";
import { RateForm } from "./rate-form";
import { saveSupplier, saveSupplierLogin } from "@/app/actions/admin";
import { setClosed } from "@/app/actions/supplier";
import { ActionButton, ActionForm, Area, Check, Field, Submit } from "@/components/form";
import { Empty, Notice, Page } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { db, run } from "@/lib/db";
import { dateTime, fromPaise, money } from "@/lib/format";
import { pick, type Key } from "@/lib/i18n";
import { getT } from "@/lib/locale";
import { getSettings } from "@/lib/settings";
import type { AdminOffer, Material, Profile, Supplier } from "@/lib/types";

export const generateMetadata = async () => ({ title: (await getT()).t("nav_suppliers") });
export default async function SupplierPage({ params }: PageProps<"/admin/suppliers/[id]">) {
  const { id } = await params, isNew = id === "new";
  await requireRole("admin");
  const { t, l } = await getT();
  if (!isNew && !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const s = isNew ? null : await run<Supplier | null>(db().from("suppliers").select("*").eq("id", id).maybeSingle());
  if (!isNew && !s) notFound();
  const [offers, mats, logins, set] = await Promise.all([
    isNew ? [] : run<AdminOffer[]>(db().from("admin_offers").select("*").eq("supplier_id", id).order("name_en")),
    isNew ? [] : run<Material[]>(db().from("materials").select("*").eq("is_active", true).order("name_en").limit(1000)),
    isNew ? [] : run<Profile[]>(db().from("profiles").select("*").eq("supplier_id", id)), getSettings()]);
  const free = mats.filter((m) => !offers.some((o) => o.material_id === m.id)).map((m) => ({ id: m.id, name: `${pick(l, m.name_en, m.name_hi)} (${t(`u_${m.unit}` as Key)})` }));
  return (
    <Page title={s?.name ?? t("add_supplier")}>
      {s?.paused_at && <div className="mb-6"><Notice><p className="mb-3">{t("supplier_is_closed", { d: dateTime(s.paused_at, l) })}</p><ActionButton action={setClosed.bind(null, s.id, false)}>{t("open_again")}</ActionButton></Notice></div>}
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-start">
        {s && <section className="panel lg:col-span-2"><h2>{t("rates_title")}</h2><p className="mb-3 max-w-prose">{t("rates_help")}</p>
          {!offers.length && <Empty text={t("no_rates_admin")} />}
          <ul className="rows">{offers.map((o) => <li key={o.id}><details><summary className="grid grid-cols-[1fr_auto] items-center gap-4 py-3"><span><b>{pick(l, o.name_en, o.name_hi)}</b>{!o.in_stock && <span className="tag tag-quiet ml-2">{t("out_of_stock")}</span>}{!o.is_active && <span className="tag tag-quiet ml-2">{t("hidden")}</span>}<span className="num block whitespace-normal">{t("rate_split", { rate: money(o.supplier_rate), comm: money(o.commission) })}</span></span><span className="rate text-2xl">{money(o.sell_price)}</span></summary><div className="pt-1 pb-5"><RateForm supplierId={s.id} offer={o} materials={[]} feeBp={set.gateway_fee_bp} /></div></details></li>)}</ul>
          {free.length > 0 && <details className="mt-3 rounded-md border-2 border-white p-4" open={!offers.length}><summary className="text-lg font-bold">{t("add_rate")}</summary><div className="mt-4"><RateForm key={offers.length} supplierId={s.id} offer={null} materials={free} feeBp={set.gateway_fee_bp} /></div></details>}</section>}
        <section className="panel"><h2 className="mb-3">{t("supplier_details")}</h2>
          <ActionForm action={saveSupplier.bind(null, id)}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="name" label={t("f_supplier_name")} defaultValue={s?.name} /><Field name="name_hi" label={t("f_name_hi")} defaultValue={s?.name_hi} lang="hi" />
              <Field name="contact_name" label={t("f_contact_person")} defaultValue={s?.contact_name} /><Field name="phone" label={t("f_wa_phone")} defaultValue={s?.phone} type="tel" inputMode="tel" />
              <Field name="gstin" label="GSTIN" defaultValue={s?.gstin} maxLength={15} />
            </div>
            <Area name="address" label={t("f_address_short")} defaultValue={s?.address} />
            <h3>{t("delivery")}</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="delivery_fee" label={t("f_delivery_fee")} defaultValue={fromPaise(s?.delivery_fee ?? 0)} inputMode="decimal" /><Field name="normal_hours" label={t("f_normal_hours")} defaultValue={s?.normal_hours ?? 48} inputMode="numeric" />
              <Field name="urgent_fee" label={t("f_urgent_fee")} defaultValue={fromPaise(s?.urgent_fee ?? 0)} inputMode="decimal" /><Field name="urgent_hours" label={t("f_urgent_hours")} defaultValue={s?.urgent_hours ?? 12} inputMode="numeric" />
            </div>
            <Check name="offers_urgent" label={t("f_offers_urgent")} defaultChecked={s?.offers_urgent ?? true} />
            <h3>{t("payout_details")}</h3>
            <div className="grid gap-4 sm:grid-cols-2"><Field name="upi_id" label={t("f_upi")} defaultValue={s?.upi_id} /><Field name="bank_name" label={t("f_bank")} defaultValue={s?.bank_name} /><Field name="bank_account" label={t("f_account")} defaultValue={s?.bank_account} inputMode="numeric" autoComplete="off" /><Field name="bank_ifsc" label="IFSC" defaultValue={s?.bank_ifsc} maxLength={11} /></div>
            <Check name="is_active" label={t("f_supplier_active")} defaultChecked={s?.is_active ?? true} />
            <Submit>{t("save_supplier")}</Submit>
          </ActionForm></section>
        {s && <section className="panel"><h2>{t("supplier_login")}</h2><p className="mt-1 mb-3">{logins.length ? t("login_exists", { list: logins.map((p) => `${p.full_name} (+91 ${p.phone})`).join(", ") }) : t("login_none")}</p>
          <ActionForm action={saveSupplierLogin.bind(null, s.id)}><Field name="full_name" label={t("f_name")} defaultValue={logins[0]?.full_name ?? s.contact_name} autoComplete="off" /><Field name="login_phone" label={t("f_login_phone")} defaultValue={logins[0]?.phone ?? s.phone} type="tel" inputMode="tel" autoComplete="off" /><Field name="password" type="password" label={t("f_set_password")} hint={t("password_hint")} autoComplete="new-password" /><Submit>{t(logins.length ? "update_login" : "create_login")}</Submit></ActionForm></section>}
      </div>
    </Page>
  );
}
