export type Role = "customer" | "supplier" | "admin";
export type Locale = "en" | "hi";
export type OrderStatus = "pending_payment" | "placed" | "accepted" | "dispatched" | "delivered" | "rejected" | "cancelled";

export type Profile = {
  id: string; role: Role; full_name: string; phone: string; email: string | null; phone_verified: boolean; locale: Locale;
  supplier_id: string | null; is_active: boolean; created_at: string;
};
export type Settings = {
  business_name: string; owner_name: string; phone: string; whatsapp: string; email: string;
  address_en: string; address_hi: string; about_en: string; about_hi: string; gstin: string; pan: string; map_url: string;
  hours_en: string; hours_hi: string; service_area_en: string; service_area_hi: string; map_pin: string;
  cod_min_percent: number; gateway_fee_bp: number; orders_open: boolean;
  offer_first_on: boolean; offer_first_max: number; offer_big_on: boolean; offer_big_min: number; offer_big_max: number; offer_loyal_on: boolean; offer_loyal_orders: number;
  offer_loyal_min: number; offer_loyal_off: number; offer_keep_percent: number; offers_until: string | null;
};
export type Pincode = { pincode: string; area_name: string; area_name_hi: string; is_active: boolean };
export type Proof = { id: string; kind: "photo" | "slip"; created_at: string };
export type ReassignOption = { supplier_id: string; supplier_name: string; supplier_phone: string; goods: number; delivery: number; payout: number; margin: number };
export type Category = { id: string; slug: string; name_en: string; name_hi: string; sort: number };
export type Material = {
  id: string; category_id: string; name_en: string; name_hi: string; brand: string; unit: string; keywords: string;
  description_en: string; description_hi: string; hsn: string; gst_rate: number; image_url: string; is_active: boolean;
};
export type MaterialHit = {
  id: string; name_en: string; name_hi: string; brand: string; unit: string; image_url: string; category_slug: string;
  min_price: number; max_price: number; supplier_count: number; updated_at: string; in_stock?: boolean;
};
export type PublicOffer = {
  id: string; material_id: string; supplier_id: string; sell_price: number; min_qty: number; in_stock: boolean; updated_at: string;
  name_en: string; name_hi: string; brand: string; unit: string; image_url: string; category_slug: string;
  supplier_name: string; supplier_name_hi: string; supplier_address: string; delivery_fee: number; offers_urgent: boolean;
  urgent_fee: number; normal_hours: number; urgent_hours: number; rating: number; review_count: number; supplier_closed: boolean;
};
export type AdminOffer = {
  id: string; supplier_id: string; material_id: string; supplier_rate: number; commission: number; sell_price: number;
  min_qty: number; in_stock: boolean; is_active: boolean; name_en: string; name_hi: string; brand: string; unit: string; supplier_name: string;
  image_url: string; category_slug: string;
};
export type Supplier = {
  id: string; name: string; name_hi: string; contact_name: string; phone: string; address: string; gstin: string; upi_id: string;
  bank_name: string; bank_account: string; bank_ifsc: string; delivery_fee: number; offers_urgent: boolean; urgent_fee: number;
  normal_hours: number; urgent_hours: number; is_active: boolean; paused_at: string | null;
};
export type OfferCode = "first" | "big" | "loyal";
/** What an order would get. note: "held" when an unpaid order has the offer, "none" when these materials leave no room for it. more: how much more material earns more_off. */
export type Deal = { code: "" | OfferCode; amount: number; note: "" | "held" | "none"; more: number; more_off: number };
export type Slot = "" | "morning" | "afternoon" | "evening";
export type Site = { id: string; label: string; contact_name: string; contact_phone: string; address: string; landmark: string; pincode: string };
export type SupplierNumbers = {
  first_day: string | null; received: number; delivered: number; earned: number; refused: number; rating: number | null; ratings: number; accept_minutes: number | null;
  by_day: { day: string; delivered: number; earned: number }[];
  materials: { name_en: string; name_hi: string; unit: string; qty: number; value: number; orders: number }[];
};
export type OrderRow = {
  id: string; order_no: string; customer_id: string; supplier_id: string; status: OrderStatus; payment_mode: "full" | "cod";
  delivery_type: "normal" | "urgent"; items_total: number; supplier_total: number; commission_total: number; delivery_fee: number; supplier_delivery_fee: number;
  vehicle_no: string; driver_name: string; driver_phone: string; reviewed: boolean;
  discount: number; offer_code: "" | OfferCode; total: number; pay_now: number; paid: number; refunded: number; cash_with_supplier: number; refund_due: number;
  contact_name: string; contact_phone: string; address: string; landmark: string; pincode: string; note: string; buyer_gstin: string;
  delivery_code: string; code_attempts: number; cancel_reason: string; settlement_id: string | null;
  created_at: string; placed_at: string | null; delivered_at: string | null;
  supplier_name: string; supplier_name_hi: string; supplier_phone: string; customer_name: string; customer_phone: string; customer_locale: Locale;
  invoice_no: string | null; invoice_token: string | null; customer_sent_at: string | null; supplier_sent_at: string | null; send_error: string | null;
  items_en: string; items_hi: string; waiting_since: string | null; deliver_on: string | null; deliver_slot: Slot;
};
export type OrderItem = {
  id: string; offer_id: string; name_en: string; name_hi: string; brand: string; unit: string; qty: number; sell_price: number;
  supplier_rate: number; commission: number; line_total: number; line_supplier: number;
};
export type OrderEvent = { id: number; status: OrderStatus | "reassigned"; actor_role: string; note: string; created_at: string };
export type Payment = {
  id: string; kind: "advance" | "full" | "balance" | "cash"; status: "created" | "captured"; amount: number; method: string;
  rzp_payment_id: string | null; gateway_fee: number; refunded: number; collected_by: "supplier" | "admin" | null; captured_at: string | null;
};
export type SettlementDue = {
  supplier_id: string; supplier_name: string; upi_id: string; bank_name: string; bank_account: string; bank_ifsc: string;
  order_count: number; goods_amount: number; delivery_amount: number; cash_with_supplier: number; commission: number; net_amount: number; order_nos: string;
};
export type Settlement = {
  id: string; supplier_id: string; settled_until: string; order_count: number; goods_amount: number; delivery_amount: number;
  cash_with_supplier: number; net_amount: number; method: string; reference: string; note: string; created_at: string;
};
export type InvoiceSnapshot = {
  seller: { name: string; address: string; phone: string; email: string; gstin: string };
  supplier: { name: string; phone: string; gstin: string };
  customer: { name: string; phone: string; address: string; landmark: string; pincode: string; gstin: string };
  order_no: string; ordered_at: string; delivered_at: string;
  items: { name: string; brand: string; unit: string; hsn: string; gst_rate: number; qty: number; price: number; total: number }[];
  items_total: number; delivery_fee: number; discount?: number; offer?: "" | OfferCode; total: number; paid_online: number; paid_cash: number;
};
export type ActionResult = { ok: true; message?: string; redirect?: string; data?: unknown } | { ok: false; error: string; fields?: Record<string, string> };
type ReportSums = { orders: number; value: number; delivered: number; commission: number; fee: number };
export type Report = ReportSums & {
  refused: number; online: number; cash: number; refunded: number; pay_fee: number; settled: number; settlements: number;
  by_day: (ReportSums & { day: string })[];
  by_supplier: (ReportSums & { id: string; name: string; name_hi: string; refused: number })[];
};
export type OfferRequest = {
  id: string; supplier_id: string; material_id: string | null; supplier_rate: number; min_qty: number; old_rate: number | null; note: string;
  status: "pending" | "approved" | "rejected" | "withdrawn"; reason: string; created_at: string; decided_at: string | null;
  name_en: string; name_hi: string; brand: string; unit: string; image_url: string; category_id: string | null; category_slug: string | null;
  supplier_name: string; supplier_name_hi: string; supplier_phone: string; current_commission: number | null; sent_image_url: string;
};
export type Analytics = {
  first_day: string | null; by_status: Partial<Record<OrderStatus, number>>; modes: { full?: number; cod?: number }; speeds: { normal?: number; urgent?: number };
  materials: { name_en: string; name_hi: string; unit: string; qty: number; value: number; orders: number }[];
  areas: { pincode: string; area_name: string | null; area_name_hi: string | null; orders: number; value: number }[];
  clients: number; new_clients: number; rating: number | null; ratings: number; accept_minutes: number | null; deliver_minutes: number | null;
};
export type BulkRequest = {
  id: string; customer_id: string; material_id: string; qty: number; pincode: string; needed_by: string | null; note: string; status: "open" | "closed"; created_at: string;
  name_en: string; name_hi: string; unit: string; image_url: string; category_id: string; category_slug: string; customer_name: string; customer_phone: string; customer_locale: Locale;
  order_id: string | null; order_no: string | null; order_status: OrderStatus | null; quotes_waiting: number; quotes_shared: number;
};
export type BulkQuote = {
  id: string; request_id: string; supplier_id: string; supplier_rate: number; delivery_fee: number; commission: number | null; valid_until: string;
  note: string; status: "sent" | "shared" | "declined"; reason: string; created_at: string;
};
export type Problem = {
  id: string; order_id: string; kind: "short" | "damaged" | "wrong" | "other"; details: string; photos: string[]; status: "open" | "resolved";
  outcome: "replacement" | "refund" | "no_action" | null; reply: string; created_at: string; resolved_at: string | null;
};
export type Spent = {
  id: string; order_no: string; day: string; supplier_name: string; supplier_name_hi: string; address: string; pincode: string; site_id: string | null; site_label: string | null;
  delivery_fee: number; discount: number; offer_code: "" | OfferCode; total: number; items: { name_en: string; name_hi: string; unit: string; qty: number; rate: number; amount: number }[];
};
