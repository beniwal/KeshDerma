# KeshDerma Clinic website

KeshDerma is a bilingual website (English and हिन्दी) for an Ayurvedic hair ("Kesh") and skin ("Derma") clinic. It includes:

- online appointment booking with real doctor availability
- Razorpay payments with GST-ready invoices
- a blog written by the doctor
- testimonials, Google reviews and before/after cases shown only with patient consent
- an admin panel for clinic staff

Conventions and architecture are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). WhatsApp message templates are in [docs/whatsapp-templates.md](docs/whatsapp-templates.md).

## Stack

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS v4 |
| Data | Supabase: Postgres with row-level security, Storage, Auth with two-factor, pg_cron |
| Payments | Razorpay: Checkout with UPI intent, hosted fallback, Payment Links, refunds |
| Messages | WhatsApp Cloud API (Meta) and Resend email |
| Other | Google Calendar sync, Google reviews via Places API (New), Cloudflare Turnstile |
| Hosting | The app on the Plesk server shared with rnch.org (PM2 behind nginx, deployed by GitHub Actions); data in Supabase cloud |

## Run it locally

You need Node 22+, pnpm 10 and Docker.

1. Install dependencies.

   ```bash
   pnpm install
   ```

2. Start local Supabase (Postgres, Auth, Storage, Mailpit).

   ```bash
   pnpm db:start
   ```

3. Create the local env file, then paste the anon and service-role keys that `pnpm exec supabase status` prints.

   ```bash
   cp .env.example .env.local
   ```

4. Create the schema and load the seed data.

   ```bash
   pnpm db:reset
   ```

5. Start the dev server. It runs at http://localhost:3100.

   ```bash
   pnpm dev
   ```

Local staff logins are created by the seed. They are for development only.

| Email | Role | Password |
|---|---|---|
| owner@keshderma.local | Owner (asked to set up two-factor on first sign-in) | KeshDerma!2026 |
| doctor@keshderma.local | Doctor | KeshDerma!2026 |
| reception@keshderma.local | Reception | KeshDerma!2026 |
| editor@keshderma.local | Content editor | KeshDerma!2026 |

The admin panel is at http://localhost:3100/admin. Emails sent by Supabase Auth, such as invites and password resets, appear in Mailpit at http://127.0.0.1:54324.

Without API keys, WhatsApp, email, Razorpay, Google and Turnstile run in development mode:

- **Messages:** they are logged and recorded as "skipped" in Admin → Messages log.
- **Payments:** a clearly labelled payment simulator replaces Razorpay Checkout.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server on port 3100 |
| `pnpm build` / `pnpm start` | Production build and server. The build is standalone, so `start` prints a warning; it still works. |
| `pnpm typecheck` | Generate route types and run TypeScript |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests and database tests (Vitest; the database tests need local Supabase) |
| `pnpm test:e2e` | Playwright end-to-end tests on phone and desktop viewports |
| `pnpm db:reset` | Recreate the local database from migrations and seeds |
| `pnpm db:types` | Regenerate `src/lib/supabase/database.types.ts` |
| `pnpm brand` | Regenerate logo, emblem and icons from `assets/brand/keshderma-logo-source.png` |

## Testing notes

- The end-to-end tests run against the dev server on port 3100. They reuse it if it is already running.
- Run one Playwright process at a time. All specs share one local database, the owner's two-factor factor and the per-IP rate limits on sign-in and public forms.
- Playwright writes its output to `.tmp/test-results`.
- Tailwind scans `src/` only (`@import "tailwindcss" source("../")` in `globals.css`). Text in docs or test output that looks like a class name can't break the CSS build.
- Run `pnpm db:reset` before a full run if earlier runs left data behind.

## Project layout

```
src/app/[locale]/        public site, /en and /hi
src/app/admin/           admin panel (staff only, English)
src/app/api/             Razorpay and WhatsApp webhooks, cron jobs, invoice downloads
src/components/          ui (design system), site chrome, feature components
src/lib/                 data access, booking engine, payments, invoices, notifications, SEO
src/messages/{en,hi}/    interface text per area
supabase/migrations/     schema, row-level security, storage, scheduled jobs
supabase/seeds/          placeholder clinic data, sample content (clearly marked)
tests/                   unit, database and end-to-end tests
deploy/                  server deploy script and the deployment guide
.github/workflows/       checks on pull requests, deploys on push to main
```

## Going live

### 1. Accounts the clinic needs

1. **Supabase.** Create a project in the Mumbai region (ap-south-1). Set `SUPABASE_DB_URL` and the deploy applies the migrations, or push them yourself (see [deploy/README.md](deploy/README.md#database-migrations)). Do **not** load `supabase/seeds/00_core.sql` staff logins in production: create the owner with the invite flow below.
2. **Razorpay.** Start with test keys, then complete KYC for live keys.
   - Add a webhook to `https://<domain>/api/razorpay/webhook` with these events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`, `payment_link.paid`.
3. **WhatsApp Business (Meta).**
   - Verify the business and add the clinic number to the WhatsApp Cloud API.
   - Submit every template in `docs/whatsapp-templates.md`. Approval can take a few days, so do this early.
   - Set the webhook to `https://<domain>/api/whatsapp/webhook`, using the same verify token as `WHATSAPP_VERIFY_TOKEN`.
4. **Resend.** Verify the sending domain (SPF and DKIM).
5. **Google Cloud.**
   - Enable Places API (New) and create an API key restricted to it.
   - Create a service account for Calendar and share the doctor's calendar with it ("Make changes to events").
6. **Cloudflare Turnstile.** Create a site key for the domain.
7. **Server and deploys.** The app runs at keshderma.scriptertech.net, inside rnch.org's Plesk subscription on the same server. Pushing to `main` deploys it. Follow [deploy/README.md](deploy/README.md) to set up the domain's nginx and the GitHub secrets, including every variable from `.env.example`.

### 2. Scheduled jobs

Supabase pg_cron runs the jobs: releasing unpaid holds, reminders, scheduled posts and Google review refreshes. Point the jobs at the live site once, in the Supabase SQL editor:

```sql
insert into app_private.config (key, value) values
  ('app_base_url', 'https://<domain>'),
  ('cron_secret', '<same value as CRON_SECRET>')
on conflict (key) do update set value = excluded.value;
```

### 3. First owner account

In Supabase Auth, invite the owner's email. Then insert their staff row in the SQL editor:

```sql
insert into public.staff (user_id, full_name, email, role)
select id, 'Owner name', email, 'owner' from auth.users where email = 'owner@clinic.in';
```

The owner signs in, sets up two-factor, and invites everyone else from Admin → Settings → Staff.

### 4. Content and facts to replace

Everything marked as a placeholder is listed on the admin dashboard under "Needs attention".

- **Admin → Settings → Clinic:** legal name, phone, WhatsApp, email, address, city, GST state code, map link, Google Place ID, review link, GSTIN, hours, social links and figures.
- **Admin → Schedule & holidays:** consultation hours, slot length, buffer, holidays, and the doctor's Google Calendar ID.
- **Admin → Services & fees:** real fees, durations and payment options.
- **Doctor profile:** full name, qualifications, registration number and photo.
- **Admin → Pages:** the doctor reviews every condition and treatment page, then marks it reviewed.
- **Admin → Feedback:** sample testimonials are marked "Sample content". Replace them with real, consented patient feedback.
- **Admin → Before / after:** add cases only with a signed consent form. The database refuses to publish a case without one.
- **Logo:** the clinic's 1254 × 1254 px PNG (`assets/brand/keshderma-logo-source.png`) is the only master; there is no vector. `pnpm brand` makes the web files and full-resolution transparent print files in `assets/brand/print/`. Signboards, banners, embossing and foil need the logo redrawn as a vector first.

### 5. Compliance notes

These are not legal advice. Have the clinic's advisers confirm them.

- **Advertising:** medical copy avoids cure and guaranteed-result claims, in line with Indian rules on advertising medical treatment and the code of conduct for Ayurveda practitioners.
- **Personal data:** patient data falls under India's Digital Personal Data Protection Act 2023.
  - Forms ask for consent.
  - The privacy policy lists the data processors.
  - The admin panel stores only what the front desk needs. It holds no clinical notes or prescriptions.
- **GST:** invoices support CGST, SGST and IGST. Consultation services default to 0% as exempt healthcare. Confirm the treatment of each service with the clinic's accountant.
