/** Mail settings from the environment. Shared by the app and by `npm run test-mail`. */
export function mailOptions(e: Record<string, string | undefined>) {
  const plain = (v = "") => v.trim().replace(/^(["'])(.*)\1$/, "$2").trim(); // Vercel keeps quotes that .env files drop
  const host = plain(e.SMTP_HOST), user = plain(e.SMTP_USER), port = Number(plain(e.SMTP_PORT)) || 587;
  const pass = /gmail|google/i.test(host) ? plain(e.SMTP_PASS).replace(/\s/g, "") : plain(e.SMTP_PASS); // Google shows app passwords in groups of four
  if (!host || !user || !pass || /your-gmail|your16char/.test(user + pass)) return null;
  const secure = /^true$/i.test(plain(e.SMTP_SECURE)) || port === 465;
  return { from: plain(e.MAIL_FROM) || user, transport: { host, port, secure, requireTLS: !secure, auth: { user, pass }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 } };
}
