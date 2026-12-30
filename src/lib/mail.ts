import "server-only";
import nodemailer from "nodemailer";
import { AppError } from "./db";
import { env } from "./env";
import { translator } from "./i18n";
import type { Locale } from "./types";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The code for a forgotten password. Leaves out the mobile number, in case the address was typed wrongly. */
export async function mailCode(to: string, name: string, code: string, l: Locale) {
  const m = env.mail, t = translator(l);
  if (!m) throw new AppError("MAIL_NOT_SENT");
  const [hello, what, time, safe] = [t("mail_hello", { name }), t("mail_what"), t("mail_time"), t("mail_safe")];
  try {
    await nodemailer.createTransport(m.transport).sendMail({
      from: m.from, to, subject: t("mail_subject", { code }),
      text: `${hello}\n\n${what}\n\n${code}\n\n${time}\n${safe}\n\nSagar Traders`,
      html: `<!doctype html><html lang="${l}"><body style="margin:0;padding:24px 12px;background:#eef3f0;font-family:Arial,'Noto Sans Devanagari',sans-serif;color:#10231b"><table role="presentation" width="100%" style="max-width:460px;margin:auto;background:#fff;border-radius:8px;border-collapse:collapse"><tr><td style="background:#062a1f;color:#fff;padding:18px 24px;font-size:21px;font-weight:bold;border-radius:8px 8px 0 0">Sagar Traders</td></tr><tr><td style="padding:24px;font-size:16px;line-height:1.5"><p style="margin:0 0 12px">${esc(hello)}</p><p style="margin:0 0 16px">${esc(what)}</p><p style="margin:0 0 16px;font-size:34px;font-weight:bold;letter-spacing:8px;background:#eef3f0;padding:14px;text-align:center;border-radius:6px">${code}</p><p style="margin:0 0 8px">${esc(time)}</p><p style="margin:0">${esc(safe)}</p></td></tr></table></body></html>`,
    });
  } catch (e) {
    const { code: why, responseCode, message } = e as { code?: string; responseCode?: number; message?: string };
    console.error(`Email code not sent: ${why ?? ""} ${responseCode ?? ""} ${message ?? e}`, why === "EAUTH" ? "Check SMTP_USER and SMTP_PASS (a Google app password, not the normal one)." : "");
    throw new AppError("MAIL_NOT_SENT");
  }
}
