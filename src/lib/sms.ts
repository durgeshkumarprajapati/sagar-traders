import "server-only";
import { AppError } from "./db";
import { env } from "./env";

/** Password codes by SMS. Twilio Verify makes the code, sends it, and checks it: it lasts 10 minutes and allows 5 tries. */
async function verify(path: string, body: Record<string, string>): Promise<{ http: number; status?: string; code?: number; message?: string }> {
  const { sid, token, service, base } = env.twilio;
  const res = await fetch(`${base}/v2/Services/${service}/${path}`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body), signal: AbortSignal.timeout(15000), cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  return { http: res.status, status: typeof json.status === "string" ? json.status : undefined, code: json.code, message: json.message };
}

export async function sendSmsCode(phone: string) {
  let r;
  try { r = await verify("Verifications", { To: `+91${phone}`, Channel: "sms" }); }
  catch (e) { console.error("SMS code not sent", e); throw new AppError("SMS_NOT_SENT"); }
  if (r.http >= 200 && r.http < 300) return;
  console.error(`SMS code not sent: Twilio ${r.http}, error ${r.code}: ${r.message}`); // on a trial, a number that is not on the verified list ends here
  throw new AppError(r.code === 60203 ? "TOO_MANY" : "SMS_NOT_SENT");
}

export async function checkSmsCode(phone: string, code: string) {
  if (!/^\d{4,10}$/.test(code)) throw new AppError("BAD_CODE");
  const r = await verify("VerificationCheck", { To: `+91${phone}`, Code: code });
  if (r.http >= 200 && r.http < 300 && r.status === "approved") return;
  if (r.http === 401 || r.http === 403 || r.http >= 500) throw new Error(`Twilio ${r.http}, error ${r.code}: ${r.message}`);
  throw new AppError(r.code === 60202 ? "TOO_MANY" : "BAD_CODE"); // 404 means expired or already used
}
