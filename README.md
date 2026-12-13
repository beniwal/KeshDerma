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
| Data | MariaDB 10.11 (mysql2 + Drizzle ORM), files on disk, staff sign-in with two-factor, scheduled jobs in the app |
| Payments | Razorpay: Checkout with UPI intent, hosted fallback, Payment Links, refunds |
| Messages | WhatsApp Cloud API (Meta) and email over SMTP |
| Other | Google Calendar sync, Google reviews via Places API (New), Cloudflare Turnstile |
| Hosting | The Plesk server shared with rnch.org: PM2 behind nginx, built and deployed by GitHub Actions |

## Run it locally

You need Node 22+ and pnpm 10.

1. Install dependencies.

   ```bash
   pnpm install
   ```

2. Have a MariaDB 10.11 server running locally, the live server's version (e.g. `brew install mariadb@10.11 && brew services start mariadb@10.11`), and create a database and a user that may also create `keshderma_t_*` databases (the tests make throwaway ones):

   ```sql
   CREATE DATABASE keshderma CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_520_ci;
   CREATE USER 'keshderma'@'localhost' IDENTIFIED BY 'keshderma-dev';
   CREATE USER 'keshderma'@'127.0.0.1' IDENTIFIED BY 'keshderma-dev';
   GRANT ALL ON `keshderma`.* TO 'keshderma'@'localhost', 'keshderma'@'127.0.0.1';
   GRANT ALL ON `keshderma\_t\_%`.* TO 'keshderma'@'localhost', 'keshderma'@'127.0.0.1';
   ```

3. Create the local env file and set `DATABASE_URL` (e.g. `mysql://keshderma:keshderma-dev@127.0.0.1:3306/keshderma`). Every other value is optional in development.

   ```bash
   cp .env.example .env.local
   ```

4. Start the dev server. It runs at http://localhost:3100. The first run creates the tables with the starter content and the local staff logins.

   ```bash
   pnpm dev
   ```

`pnpm dev` applies new migrations each time it starts. The local staff logins are for development only.

| Email | Role | Password |
|---|---|---|
| owner@keshderma.local | Owner (asked to set up two-factor on first sign-in) | KeshDerma!2026 |
| doctor@keshderma.local | Doctor | KeshDerma!2026 |
| reception@keshderma.local | Reception | KeshDerma!2026 |
| editor@keshderma.local | Content editor | KeshDerma!2026 |

The admin panel is at http://localhost:3100/admin. Staff invitation and password reset links are printed in the dev server's terminal, and an invitation link also shows to the owner who sent it.

Without API keys, WhatsApp, email, Razorpay, Google and Turnstile run in development mode:

- **Messages:** they are logged and recorded as "skipped" in Admin → Messages log. Once email is set up in Admin → Settings → Email (or `SMTP_*` is set), emails really go out.
- **Payments:** a clearly labelled payment simulator replaces Razorpay Checkout.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server on port 3100 |
| `pnpm build` / `pnpm start` | Production build (applies migrations first) and server |
| `pnpm typecheck` | Generate route types and run TypeScript |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests and database tests (Vitest; each test file uses throwaway `keshderma_t_*` MySQL databases on the `DATABASE_URL` server) |
| `pnpm test:e2e` | Playwright end-to-end tests on phone and desktop viewports |
| `pnpm db:reset` | Empty the local database (localhost only) and recreate it with the starter content and staff logins |
| `pnpm db:generate` | Write a migration in `drizzle/` after changing `src/lib/db/schema.ts` |
| `pnpm create-admin <email> <password>` | Create an owner account, or reset an account's password and make it an owner |
| `pnpm backup` | Archive a database dump (`mysqldump`) and the files into `nightly-backups/` |
| `pnpm db:import-sqlite <file>` | One-off: copy a SQLite database from before the move to MySQL into an empty database (see [deploy/MYSQL-CUTOVER.md](deploy/MYSQL-CUTOVER.md)) |
| `pnpm brand` | Regenerate logo, emblem and icons from `assets/brand/keshderma-logo-source.png` |

## Testing notes

- The end-to-end tests run against the dev server on port 3100. They reuse it if it is already running.
- Run one Playwright process at a time. All specs share one local database, the owner's two-factor secret and the per-IP rate limits on sign-in and public forms.
- The test server starts with email turned off (`DISABLE_EMAIL=1`), so tests never send real email, even with settings saved in admin.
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
src/lib/db/              schema, atomic operations (booking, refunds, invoice numbers), starter content
drizzle/                 database migrations
scripts/                 database setup, create-admin, backup
data/                    the local database and uploaded files (not committed)
tests/                   unit, database and end-to-end tests
deploy/                  server deploy script and the deployment guide
.github/workflows/       checks on pull requests, deploys on push to main
```

## Going live

### 1. Accounts the clinic needs

1. **Razorpay.** Start with test keys, then complete KYC for live keys.
   - Add a webhook to `https://<domain>/api/razorpay/webhook` with these events: `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`, `payment_link.paid`.
2. **WhatsApp Business (Meta).**
   - Verify the business and add the clinic number to the WhatsApp Cloud API.
   - Submit every template in `docs/whatsapp-templates.md`. Approval can take a few days, so do this early.
   - Enter the access token, phone number ID, app secret and reception number in Admin → Settings → Integrations → WhatsApp, and send a test message from there.
   - Set the webhook to `https://<domain>/api/whatsapp/webhook`, using the verify token shown on that admin page.
3. **Email.** An SMTP mailbox: Gmail with an app password, a Plesk mailbox with DKIM and SPF, or a transactional email service.
4. **Google Cloud.**
   - Enable Places API (New) and create an API key restricted to it.
   - Create a service account for Calendar and share the doctor's calendar with it ("Make changes to events").
   - Enter both in Admin → Settings → Integrations → Google, and use "Check connection".
5. **Cloudflare Turnstile.** Create a widget for the domain and enter both keys in Admin → Settings → Integrations → Turnstile.
6. **Server and deploys.** The app runs at https://www.keshderma.com (set up on the server under the domain keshderma.scriptertech.net), inside rnch.org's Plesk subscription on the same server. Pushing to `main` deploys it. Follow [deploy/README.md](deploy/README.md) to set up the domain's nginx and the GitHub secrets, including the variables from `.env.example` (WhatsApp, Google, Turnstile and email can be left empty and set up in admin instead).

### 2. Scheduled jobs

The app runs them itself while it is up: releasing unpaid holds, reminders, scheduled posts and Google review refreshes ([src/lib/scheduler.ts](src/lib/scheduler.ts)). They only need `CRON_SECRET`.

### 3. First owner account

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the environment's settings for one deploy, or run `pnpm create-admin` on the server (see [deploy/README.md](deploy/README.md#first-deploy)). The owner signs in, sets up two-factor, and invites everyone else from Admin → Settings → Staff.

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
  - Patient data is stored on the clinic's web server (in the UK), in its MySQL database and in `data/` next to the site. Back it up nightly (see [deploy/README.md](deploy/README.md#data-and-backups)).
  - The admin panel stores only what the front desk needs. It holds no clinical notes or prescriptions.
- **GST:** invoices support CGST, SGST and IGST. Consultation services default to 0% as exempt healthcare. Confirm the treatment of each service with the clinic's accountant.
