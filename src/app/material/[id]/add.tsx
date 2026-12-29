"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { cart, useCart } from "@/components/cart-store";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Quantity } from "@/components/quantity";

export function AddToCart({ offerId, min, decimal, unit }: { offerId: string; min: number; decimal: boolean; unit: string }) {
  const { t } = useT(), toast = useToast(), router = useRouter(), inCart = useCart().find((x) => x.offerId === offerId);
  const [qty, setQty] = useState(min);
  if (inCart) return <button type="button" className="btn btn-main" onClick={() => router.push("/cart")}>{t("in_cart_open")}</button>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Quantity value={qty} min={min} decimal={decimal} unit={unit} onChange={setQty} />
      <button type="button" className="btn btn-main" onClick={() => { cart.add(offerId, qty); toast(t("added")); }}>{t("add_to_cart")}</button>
    </div>
  );
}
