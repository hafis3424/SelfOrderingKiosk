# Self-Ordering Kiosk SaaS (Multi-Branch QSR)

A cloud-based, multi-tenant **Self-Ordering Kiosk (SSOK)** Progressive Web App built with **React + Vite + TypeScript + Tailwind CSS + Zustand** and **Supabase** (PostgreSQL with RLS, Auth, Realtime, Storage, and Edge Functions).

Designed for regional QSR chains (10–100 branches) to run on Android phones, tablets, and commercial POS touchscreens without expensive proprietary kiosk hardware.

## Planned Modules & Routes
| Route | Purpose |
| --- | --- |
| `/kiosk/:branchSlug` | Customer touch ordering UI (English / മലയാളം toggle, Dine-In / Takeaway, smart upsells, UPI QR & Pay at Counter, offline fallback) |
| `/kitchen/:branchSlug` | Live Kitchen Display System (KDS) with Realtime sync, audio alert chime, and single-tap status workflow |
| `/admin` | HQ global menu/image/upsell management (`super_admin`), branch stock toggles (`branch_manager`), and daily sales analytics |
| `/login` | Supabase Auth email/password login |

## Printing Support
- **PDF / System Print (Default):** Clean 58mm thermal-receipt layout printed via the browser print dialog (works directly with *Microsoft Print to PDF* / *Save as PDF* while no physical printer is attached).
- **Web Bluetooth ESC/POS (Hardware-Ready):** Switchable driver architecture (`pdf` ↔ `bluetooth`) so a 58mm Bluetooth thermal printer can be paired later from the PIN-protected Kiosk Settings modal.

## Tech Stack
- **Frontend:** React, Vite, TypeScript, Tailwind CSS, Zustand, React Router, Lucide React
- **Offline / PWA:** `vite-plugin-pwa` + IndexedDB / localStorage cache
- **Backend:** Supabase (Free Tier compatible — PostgreSQL + RLS, Realtime, Storage, Deno Edge Functions)
- **Payments:** Razorpay Dynamic UPI QR (Edge Functions + webhook verification, with `DEMO_MODE=true`)
- **Hosting:** Vercel or Netlify (HTTPS required for Web Bluetooth API)

## Getting Started (Local Development)

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in your Supabase URL and public anon key:
   ```bash
   cp .env.example .env
   ```
   > Never commit `.env` or any `service_role` / Razorpay secret keys.

3. **Set up Supabase Database**
   Run [`supabase/schema.sql`](./supabase/schema.sql) in your Supabase project's **SQL Editor**. It creates all multi-tenant tables, Row Level Security (RLS) policies, atomic token/order RPCs, Realtime publication, the `menu-images` storage bucket, and sample placeholder QSR seed data.

4. **Start the dev server**
   ```bash
   npm run dev
   ```

## Milestones
- [x] **Milestone 1:** Project scaffold (Vite + React + TS + Tailwind + Zustand + Supabase client) & `supabase/schema.sql` with RLS and seed data
- [x] **Milestone 2:** `/kiosk/:branchSlug` (Attract screen, EN/ML toggle, Menu grid, Cart, Upsell modal, Mock UPI QR & Pay at Counter, offline cache, 58mm PDF receipt)
- [x] **Milestone 3:** `/kitchen/:branchSlug` (PIN unlock, live sync + Realtime, Web Audio alert chime, elapsed timers, status workflow)
- [x] **Milestone 4:** `src/utils/printer.ts` (PDF/print default + Web Bluetooth 58mm ESC/POS + 5-tap PIN-protected Kiosk Settings modal)
- [x] **Milestone 5:** Supabase Edge Functions (`create-upi-qr` & `razorpay-webhook`) for Razorpay Dynamic UPI QR (`DEMO_MODE=true` toggle)
- [x] **Milestone 6:** `/login` & `/admin` dashboard (Analytics, branch stock toggles, global menu CRUD, image uploads, upsell pairing, branch manager)

## Security Notes
- Row Level Security (RLS) is enabled on every table.
- Sensitive branch fields (`kiosk_pin`, `upi_id`) are excluded from the public `public_branches` view; PIN checks run via the `verify_kiosk_pin` RPC.
- Order pricing and daily sequential token numbers are computed server-side inside `create_order_atomic` with UUID `idempotency_key` duplicate protection.
- Change the default seed `kiosk_pin` (`1234`) before deploying to production.

## License
[MIT](./LICENSE) © 2026 Mohammed Hafis K
