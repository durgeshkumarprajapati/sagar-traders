import { AppError } from "@/lib/db";
import { confirmPayment, finishRefundFromWebhook, webhookSignatureOk } from "@/lib/razorpay";

/** Razorpay calls this even if the client closed the browser after paying, so no paid order is ever lost. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!webhookSignatureOk(raw, req.headers.get("x-razorpay-signature") ?? "")) return new Response("Bad signature", { status: 400 });
  try {
    const e = JSON.parse(raw) as { event: string; payload: { payment?: { entity: { id: string } }; refund?: { entity: { id: string; notes?: { refund?: string } } } } };
    if (["payment.authorized", "payment.captured", "order.paid"].includes(e.event) && e.payload.payment) await confirmPayment(e.payload.payment.entity.id);
    if ((e.event === "refund.processed" || e.event === "refund.failed") && e.payload.refund) {
      await finishRefundFromWebhook(e.payload.refund.entity.id, e.payload.refund.entity.notes?.refund, e.event === "refund.processed");
    }
    return Response.json({ ok: true });
  } catch (e) {
    // Payments that are not from this app (same Razorpay account) are acknowledged; real faults ask Razorpay to retry.
    if (e instanceof AppError && e.code === "PAYMENT_NOT_FOUND") return Response.json({ ok: true, ignored: true });
    console.error("Webhook failed", e);
    return new Response("Try again", { status: 500 });
  }
}
