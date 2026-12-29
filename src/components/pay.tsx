"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { finishPayment, startPayment, type Checkout } from "@/app/actions/orders";
import { useT } from "./i18n";
import { useToast } from "./toast";
import { ErrorBox } from "./form";

type Handler = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type Rzp = new (o: Record<string, unknown>) => { open: () => void };

function load(): Promise<Rzp> {
  const w = window as unknown as { Razorpay?: Rzp };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => (w.Razorpay ? res(w.Razorpay) : rej(new Error("no razorpay")));
    s.onerror = () => { s.remove(); rej(new Error("blocked")); };
    document.head.append(s);
  });
}
/** Opens Razorpay's payment window. Resolves with its answer, or null if the client closed it. */
export async function openRazorpay(c: Checkout, title: string): Promise<Handler | null> {
  const Razorpay = await load();
  return new Promise((res) => new Razorpay({
    key: c.key, order_id: c.rzpOrderId, amount: c.amount, currency: "INR", name: "Sagar Traders", description: title, image: `${location.origin}/icons/icon-192.png`,
    prefill: { name: c.name, contact: `+91${c.phone}` }, theme: { color: "#0b3d2e" }, retry: { enabled: true },
    handler: (r: Handler) => res(r), modal: { ondismiss: () => res(null), confirm_close: true },
  }).open());
}

export function PayButton({ orderId, children, className = "btn btn-main w-full" }: { orderId: string; children: React.ReactNode; className?: string }) {
  const { t } = useT(), router = useRouter(), toast = useToast();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const go = async () => {
    setBusy(true); setError("");
    try {
      const r = await startPayment(orderId);
      if (!r.ok) return setError(r.error);
      const { checkout } = r.data as { checkout: Checkout };
      const paid = await openRazorpay(checkout, t("order_no", { no: checkout.orderNo }));
      if (!paid) return setError(t("pay_closed"));
      const done = await finishPayment(paid);
      if (done.ok) toast(done.message ?? ""); else setError(done.error);
      router.refresh();
    } catch { setError(t("err_PAYMENT_OPEN")); } finally { setBusy(false); }
  };
  return <div><button type="button" className={className} disabled={busy} onClick={go}>{busy ? t("working") : children}</button>{error && <div className="mt-3"><ErrorBox>{error}</ErrorBox></div>}</div>;
}
