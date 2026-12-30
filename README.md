# Sagar Traders

A web app and PWA where people in Raipur compare building material rates from suppliers, order, pay and rate the service.
Next.js 16, Supabase, Razorpay, web push (VAPID), WhatsApp Business API. English and Hindi.

| Who | What they can do |
|---|---|
| Client | Search, compare suppliers, order (normal, urgent or a chosen day), order again, saved sites, pay in full or 20%+ advance, track, cancel, get the invoice, rate |
| Supplier | Own dashboard, stock and open/closed switches, get push alerts with the client's name and number, accept or refuse, add vehicle and driver, add delivery photos, complete with the delivery code, see payouts, send products, rates and photos for approval |
| Admin | Approve supplier products with a commission, suppliers, materials, rates and commission, PIN codes, all orders, giving a refused order to another supplier, refunds, daily settlement, a dashboard with charts, reports (commission by day, orders by supplier, payments, settlement history), clients, reviews, business details |

## Put the demo online

You need Node 22, and accounts on Supabase, Vercel, GitHub and Razorpay.

1. **Supabase.** Create a project (choose Mumbai). In the SQL editor, run these files one by one, in this order:
   `supabase/migrations/0001_schema.sql`, `0002_functions.sql`, `0003_security.sql`, `0004_release_2.sql`, `0005_reports.sql`, `0006_supplier_requests.sql`, `0007_dashboard.sql`, `0008_product_photos.sql`, `0009_any_supplier.sql`, `0010_easier_orders.sql`, `0011_bulk_problems_alerts.sql`, `0012_smart_search.sql`, then `supabase/seed_base.sql`.
   If you already set up the first version, run only the files you have not run yet.
   Or let the project do it: put the Session pooler address in `.env` as `DATABASE_URL` and run `npm run db:migrate`. It skips what already ran, shows the rest and asks before running it.
   For a demo, also run `supabase/seed_demo.sql` (made-up suppliers and rates).
   In Authentication settings, turn **off** "Allow new users to sign up". The app creates accounts itself.
2. **Keys.** Copy `.env.example` to `.env.local` and fill it in.
   Product and delivery photos are kept in Supabase Storage, in the `materials` (public) and `proofs` (private) buckets. The app makes them if they are missing.
   Testing with your own Postgres? Set `SUPABASE_STORAGE_URL` and `SUPABASE_STORAGE_SECRET_KEY` to your Supabase project and only the photos go there.
   Run `npm install`, then `npm run vapid` to make the push keys.
3. **Accounts.**
   `npm run create-admin -- 98XXXXXXXX "Your name" "a-strong-password"`
   For a demo: `npm run demo-logins -- "a-demo-password"` creates a client (9000000009) and suppliers (9000000001 to 9000000003).
4. **Try it** with `npm run dev`, at http://localhost:3000.
5. **Vercel.** Push the folder to a private GitHub repository and import it in Vercel. Add every value from `.env.local` as an environment variable,
   with `APP_URL` set to your live address. Deploy.
6. **Razorpay webhook.** In Razorpay (test mode), add `https://YOUR-ADDRESS/api/razorpay/webhook` with the same secret as `RAZORPAY_WEBHOOK_SECRET`.
   Tick `payment.captured`, `payment.authorized`, `order.paid`, `refund.processed`, `refund.failed`.
   Set payment capture to automatic.
7. Sign in as admin. The Today page lists any setup step that is still missing. Fill in Settings: phone and GSTIN. The address, hours, email and map are already there.

**GSTIN:** `23ABCDE1234F1Z5` was not loaded. 23 is the code for Madhya Pradesh (Chhattisgarh is 22), and its last character fails the GST check.
The app refuses invalid numbers, because a tax invoice with a wrong GSTIN is not valid. Copy the real one from the GST certificate.

Notifications need https (or localhost). On iPhone the app must first be added to the Home Screen.

## Forgot password by email

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM`. For Gmail, `SMTP_PASS` is an app password (Google Account > Security > 2-Step Verification > App passwords).
Check them with `npm run test-mail -- you@example.com`. "Forgot password" then sends its code to the email saved in the person's account.
An account without an email uses SMS or WhatsApp if one is set up. Otherwise the person is asked to call, and the admin sets a new password.

## Forgot password by SMS

Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_VERIFY_SERVICE_SID` (Twilio Console > Verify > Services). "Forgot password" then sends its code by SMS.
Sign-up and sign-in do not change. On a Twilio trial, only the numbers verified in your Twilio account receive codes. Everyone else is asked to call.
Without these values the app uses WhatsApp if that is connected, and otherwise shows the phone number to call.

## WhatsApp invoices

Until this is connected, each delivered order has buttons that open WhatsApp with the invoice link ready to send.

For automatic sending, set up the WhatsApp Business Platform in Meta Business, add a permanent token and the phone number ID, and get two templates approved **in both English (en) and Hindi (hi)**:

- `order_invoice`, category Utility, header type **Document**, body with four variables:
  `Hello {{1}}, your order {{2}} has been delivered. Invoice number {{3}}, total {{4}}. Thank you for choosing Sagar Traders.`
- `login_code`, category Authentication, with a copy-code button.

Once connected, clients can sign in with a WhatsApp code instead of a password, new clients must confirm their number with a code, and "Forgot password" works by itself.
Without it, numbers are not verified and the admin sets new passwords from the Clients page.

## How money works

- Sell price = supplier rate + commission. The database calculates it, so it cannot be typed wrong.
- All online money goes to the Razorpay account of Sagar Traders.
- An order reaches the supplier only after the payment is confirmed with Razorpay.
- **Settlement = material at supplier rate + delivery charge − cash the supplier already collected.** Only delivered orders count.
  If the supplier holds more cash than they are owed, the app shows how much to collect from them.
- The app records a settlement. It does not send money: pay by bank or UPI first, then enter the UTR.
- Delivery charges go to the supplier in full.
- **Refused orders:** the admin gives the order to another supplier or refunds it. The client's price never changes, so the admin's margin does, and the app shows it (even a loss) before confirming.
  The client is told, and can cancel for a full refund until the new supplier accepts.
- Every evening around 9 pm the admin is reminded to settle.

## Before going live

- [ ] Move from Vercel Hobby to Pro, and use a Supabase plan with backups.
- [ ] Remove demo data: start a new Supabase project and skip `seed_demo.sql`.
- [ ] Razorpay KYC, live keys, a live webhook. Place and refund one real order.
- [ ] A CA confirms who issues the tax invoice, GST TCS, HSN codes and every GST rate in the starter list.
- [ ] A lawyer reads the four policy pages (`src/i18n/legal.ts`).
- [ ] Check the PIN codes page: which areas are on, and the missing area names.
- [ ] Your own domain, set in `APP_URL`.
- [ ] Test notifications on the phones the admin and suppliers really use.

## Checks

`npm run typecheck`, `npm run lint`, `npm test`.
The database tests need a scratch Postgres 16 server, never your real one: `PGURL=postgres://postgres@localhost:5432 npm test`.

## Where things are

- `supabase/migrations`: tables, and all order, payment, refund and settlement rules
- `src/app`: pages. `src/app/actions`: everything a button does. `src/app/api`: Razorpay webhook, invoice PDF, nightly job
- `src/lib`: Razorpay, push, WhatsApp, invoice. `src/i18n`: every word in the app, English and Hindi

The browser never reads the database directly. All access goes through the server, which checks the person's role first.
Clients never receive the supplier rate or commission.
