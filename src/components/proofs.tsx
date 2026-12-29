import { addProof } from "@/app/actions/orders";
import { ActionForm, Field, Select, Submit } from "./form";
import { dateTime } from "@/lib/format";
import type { T } from "@/lib/i18n";
import type { Locale, Proof } from "@/lib/types";

/** Delivery photos and weighbridge slips. Suppliers and the admin can add; clients can look. */
export function Proofs({ orderId, proofs, canAdd, t, l }: { orderId: string; proofs: Proof[]; canAdd: boolean; t: T; l: Locale }) {
  if (!proofs.length && !canAdd) return null;
  return (
    <section className="panel">
      <h2>{t("proofs")}</h2>
      {proofs.length > 0 && <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{proofs.map((p) => (
        <li key={p.id}><a href={`/api/proof/${p.id}`} target="_blank" rel="noreferrer" className="block">
          {/* Private photos are served by our own route, which checks who is asking. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/proof/${p.id}`} alt={t(`proof_${p.kind}`)} loading="lazy" className="aspect-square w-full rounded-md object-cover" />
          <span className="mt-1 block font-semibold">{t(`proof_${p.kind}`)}</span><span className="num whitespace-normal">{dateTime(p.created_at, l)}</span></a></li>
      ))}</ul>}
      {canAdd && proofs.length < 6 && <ActionForm key={proofs.length} action={addProof.bind(null, orderId)} className="mt-3 space-y-4">
        <p>{t("proof_help")}</p>
        <div className="grid gap-4 sm:grid-cols-2"><Select name="kind" label={t("proof_kind")} defaultValue="photo"><option value="photo">{t("proof_photo")}</option><option value="slip">{t("proof_slip")}</option></Select><Field name="file" type="file" accept="image/jpeg,image/png,image/webp" label={t("f_photo")} /></div>
        <Submit className="btn">{t("proof_add")}</Submit>
      </ActionForm>}
    </section>
  );
}
