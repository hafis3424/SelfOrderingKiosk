# Supabase Edge Functions — Razorpay Dynamic UPI QR

Two Deno/TypeScript Edge Functions handle secure UPI QR creation and webhook verification:

1. **`create-upi-qr`** — Generates a single-use dynamic UPI QR using the **server-stored** order total (prevents price tampering). Respects `DEMO_MODE=true` for testing without Razorpay keys.
2. **`razorpay-webhook`** — Verifies Razorpay's HMAC-SHA256 `x-razorpay-signature` header and idempotently marks `orders.payment_status = 'paid'`.

## Deploy Later When Razorpay Account Is Ready

1. **Login via Supabase CLI** (uses your Supabase token directly — no browser/MCP conflict):
   ```powershell
   npx.cmd supabase login
   npx.cmd supabase link --project-ref YOUR_PROJECT_REF
   ```

2. **Set Server Secrets** (never commit these to GitHub!):
   ```powershell
   npx.cmd supabase secrets set DEMO_MODE=false
   npx.cmd supabase secrets set RAZORPAY_KEY_ID=rzp_live_or_test_key
   npx.cmd supabase secrets set RAZORPAY_KEY_SECRET=your_razorpay_secret
   npx.cmd supabase secrets set RAZORPAY_WEBHOOK_SECRET=your_webhook_secret
   ```

3. **Deploy Both Functions**
   ```powershell
   npx.cmd supabase functions deploy create-upi-qr
   npx.cmd supabase functions deploy razorpay-webhook --no-verify-jwt
   ```
   *(Note: `--no-verify-jwt` is required on `razorpay-webhook` because Razorpay posts directly and authentication is enforced via HMAC signature verification.)*

4. **Configure Webhook in Razorpay Dashboard**
   - Webhook URL: `https://<YOUR_PROJECT_REF>.supabase.co/functions/v1/razorpay-webhook`
   - Events to enable: `qr_code.credited` and `payment.captured`
   - Set the exact same Webhook Secret in Razorpay and `RAZORPAY_WEBHOOK_SECRET`.

5. **Switch Frontend Out of Demo Mode**
   - Set `VITE_DEMO_MODE=false` in your local `.env` / Vercel / Netlify environment settings.
