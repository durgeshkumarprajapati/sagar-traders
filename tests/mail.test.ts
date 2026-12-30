import { expect, it } from "vitest";
import { mailOptions } from "../src/lib/mail-options";
it("reads mail settings the way people paste them", () => {
  const e = { SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "587", SMTP_SECURE: "false", SMTP_USER: "a@gmail.com", SMTP_PASS: '"abcd efgh ijkl mnop"', MAIL_FROM: '"Sagar Traders <a@gmail.com>"' }, m = mailOptions(e)!;
  expect(m.from).toBe("Sagar Traders <a@gmail.com>"); expect(m.transport).toMatchObject({ port: 587, secure: false, requireTLS: true, auth: { user: "a@gmail.com", pass: "abcdefghijklmnop" } });
  expect(mailOptions({ ...e, SMTP_PORT: "465" })!.transport.secure).toBe(true); expect(mailOptions({ ...e, SMTP_PASS: "your16charapppassword" })).toBeNull(); expect(mailOptions({})).toBeNull();
});
