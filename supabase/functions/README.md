# Supabase Edge Functions

## 1. Staff Account Creation & Password Reset (`manage-staff-user`)
Lets `platform_admin` create **`super_admin`** (Brand Owner) and **`branch_manager`** logins, reset passwords, and remove accounts **directly from `/platform` and `/admin`** — no Supabase Dashboard or SQL needed!

Deploy once from your project folder:
```powershell
npx.cmd supabase login
npx.cmd supabase link --project-ref YOUR_PROJECT_REF
npx.cmd supabase functions deploy manage-staff-user
```
*(Supabase automatically injects `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` inside Edge Functions.)*

---

## 2. Razorpay Dynamic UPI QR (`create-upi-qr` & `razorpay-webhook`)

1. **`create-upi-qr`** — Generates a single-use dynamic UPI QR using the **server-stored** order total (prevents price tampering). Respects `DEMO_MODE=true` for testing without Razorpay keys.
2. **`razorpay-webhook`** — Verifies Razorpay's HMAC-SHA256 `x-razorpay-signature` header and idempotently marks `orders.payment_status = 'paid'`.

Deploy when Razorpay credentials are ready:
```powershell
npx.cmd supabase secrets set DEMO_MODE=false
npx.cmd supabase secrets set RAZORPAY_KEY_ID=rzp_live_or_test_key
npx.cmd supabase secrets set RAZORPAY_KEY_SECRET=your_razorpay_secret
npx.cmd supabase secrets set RAZORPAY_WEBHOOK_SECRET=your_webhook_secret

npx.cmd supabase functions deploy create-upi-qr
npx.cmd supabase functions deploy razorpay-webhook --no-verify-jwt
```

Configure in Razorpay Dashboard:
- Webhook URL: `https://<YOUR_PROJECT_REF>.supabase.co/functions/v1/razorpay-webhook`
- Events: `qr_code.credited` and `payment.captured`
- Set `VITE_DEMO_MODE=false` in `.env` / Vercel / Netlify.
