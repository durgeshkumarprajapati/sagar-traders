import "server-only";
import { mailOptions } from "./mail-options";

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}
const opt = (name: string) => process.env[name] || "";

export const env = {
  get supabaseUrl() { return need("SUPABASE_URL"); },
  get supabasePublishableKey() { return need("SUPABASE_PUBLISHABLE_KEY"); },
  get supabaseSecretKey() { return need("SUPABASE_SECRET_KEY"); },
  // Photos can go to a Supabase project even while the data is on your own Postgres. Empty means the project above.
  get storageUrl() { return (opt("SUPABASE_STORAGE_URL") || need("SUPABASE_URL")).replace(/\/+$/, ""); },
  get storageSecretKey() { return opt("SUPABASE_STORAGE_URL") ? need("SUPABASE_STORAGE_SECRET_KEY") : need("SUPABASE_SECRET_KEY"); },
  get cronSecret() { return opt("CRON_SECRET"); },
  get appUrl() {
    if (opt("APP_URL")) return opt("APP_URL").replace(/\/$/, "");
    if (opt("VERCEL_PROJECT_PRODUCTION_URL")) return `https://${opt("VERCEL_PROJECT_PRODUCTION_URL")}`;
    return "http://localhost:3000";
  },
  razorpay: {
    get keyId() { return opt("RAZORPAY_KEY_ID"); },
    get keySecret() { return opt("RAZORPAY_KEY_SECRET"); },
    get webhookSecret() { return opt("RAZORPAY_WEBHOOK_SECRET"); },
    get base() { return opt("RAZORPAY_API_BASE") || "https://api.razorpay.com"; }, // overridden only by the test suite
  },
  vapid: {
    get publicKey() { return opt("VAPID_PUBLIC_KEY"); },
    get privateKey() { return opt("VAPID_PRIVATE_KEY"); },
    get subject() { return opt("VAPID_SUBJECT") || "mailto:admin@example.com"; },
  },
  twilio: {
    get sid() { return opt("TWILIO_ACCOUNT_SID"); },
    get token() { return opt("TWILIO_AUTH_TOKEN"); },
    get service() { return opt("TWILIO_VERIFY_SERVICE_SID"); },
    get base() { return opt("TWILIO_API_BASE") || "https://verify.twilio.com"; }, // overridden only by the test suite
  },
  /** Null until SMTP_HOST, SMTP_USER and SMTP_PASS are filled in. */
  get mail() { return mailOptions(process.env); },
  whatsapp: {
    get token() { return opt("WHATSAPP_TOKEN"); },
    get phoneId() { return opt("WHATSAPP_PHONE_NUMBER_ID"); },
    get base() { return `${opt("WHATSAPP_API_BASE") || "https://graph.facebook.com"}/${opt("WHATSAPP_API_VERSION") || "v24.0"}`; },
    get invoiceTemplate() { return opt("WHATSAPP_INVOICE_TEMPLATE") || "order_invoice"; },
    get otpTemplate() { return opt("WHATSAPP_OTP_TEMPLATE") || "login_code"; },
  },
};

export const live = {
  razorpay: () => !!(env.razorpay.keyId && env.razorpay.keySecret),
  razorpayTest: () => env.razorpay.keyId.startsWith("rzp_test_"),
  webhook: () => !!env.razorpay.webhookSecret,
  push: () => !!(env.vapid.publicKey && env.vapid.privateKey),
  mail: () => !!env.mail,
  sms: () => !!(env.twilio.sid && env.twilio.token && env.twilio.service) && !/\.\.\./.test(env.twilio.sid + env.twilio.token + env.twilio.service), // "AC..." is the sample text, not a key
  whatsapp: () => !!(env.whatsapp.token && env.whatsapp.phoneId),
  cron: () => !!env.cronSecret,
};
