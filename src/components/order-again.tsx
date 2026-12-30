"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { orderAgain } from "@/app/actions/orders";
import { cart, type CartLine } from "./cart-store";
import { ErrorBox } from "./form";
import { useT } from "./i18n";
import { useToast } from "./toast";

/** Fills the cart with a past order and opens it, so the client can check today's rates before paying. */
export function OrderAgain({ id, className = "btn" }: { id: string; className?: string }) {
  const { t } = useT(), router = useRouter(), toast = useToast(), [pending, start] = useTransition(), [error, setError] = useState("");
  return (
    <>
      <button type="button" className={className} disabled={pending} onClick={() => start(async () => {
        const r = await orderAgain(id).catch(() => ({ ok: false as const, error: t("err_OFFLINE") }));
        if (!r.ok) return setError(r.error);
        setError(""); cart.put(r.data as CartLine[]); toast(r.message ?? ""); router.push("/cart");
      })}>{pending ? t("working") : t("order_again")}</button>
      {error && <div className="mt-2 w-full"><ErrorBox>{error}</ErrorBox></div>}
    </>
  );
}
