/** Checks the mail settings in .env by sending one email.  npm run test-mail -- you@example.com */
import nodemailer from "nodemailer";
import { mailOptions } from "../src/lib/mail-options";

async function main() {
  const to = process.argv[2], m = mailOptions(process.env);
  if (!to?.includes("@")) throw new Error("Add an address: npm run test-mail -- you@example.com");
  if (!m) throw new Error("Fill SMTP_HOST, SMTP_USER and SMTP_PASS in .env first.");
  await nodemailer.createTransport(m.transport).sendMail({ from: m.from, to, subject: "Sagar Traders: email works", text: "Your mail settings are right. Password codes can be sent by email." });
  console.log(`Sent to ${to}. Look in the inbox, and in spam.`);
}
main().catch((e) => {
  console.error("Not sent.", e.code === "EAUTH" ? "Gmail refused the sign-in. SMTP_PASS must be an app password (myaccount.google.com/apppasswords), made for the same address as SMTP_USER." : ["ETIMEDOUT", "ECONNREFUSED", "ESOCKET", "ECONNECTION", "EDNS"].includes(e.code) ? `Could not reach the mail server. Your network may block it. (${e.message})` : e.message);
  process.exitCode = 1;
});
