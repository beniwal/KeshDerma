# Handover: build status

> **Since December 2026 the database is MySQL 8, not SQLite** (branch `mysql`; see
> [deploy/MYSQL-CUTOVER.md](../deploy/MYSQL-CUTOVER.md) and [ARCHITECTURE.md](ARCHITECTURE.md)). The
> SQLite details below are kept as a record of that time.

Last updated 14 Nov 2026. All six workstreams are finished and integrated. This file records how the build was verified, what each workstream built, and what is still needed before launch. The approved plan is in `~/.claude/plans/https-www-keshayurved-com-https-www-arog-misty-gosling.md`. Architecture rules are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Verification on 14 Nov (after the move from Supabase to SQLite)

| Check | Result |
|---|---|
| `pnpm db:reset` (2 migrations, starter content, local staff logins) | Clean |
| `pnpm typecheck` | Clean |
| `pnpm lint` | Clean |
| `pnpm test` (unit and database, on a throwaway SQLite file) | 340 passed in 29 files |
| `pnpm build` | Succeeds: 208 pages, no warnings |
| `pnpm test:e2e` (7 specs, phone and desktop, 84 tests) | 80 pass, 4 skipped by design. The first full run had 6 failures: 5 owner tests because `ADMIN_REQUIRE_OWNER_MFA=false` in `.env.local` (they expect two-factor), and 1 blog test that failed when Next streamed the metadata, which now accepts that. Re-runs of the admin, payments and blog specs with two-factor on passed. |
| Server deploy (`deploy/remote-deploy.sh`) in a Linux container with Node 22 and PM2 | First deploy creates the database and the owner from `ADMIN_EMAIL`; a second deploy backs the database up, reuses the build cache and goes live. |

Not done yet: Lighthouse on throttled mobile, Google Rich Results Test, and a sandbox send of a WhatsApp and an email template. These need a deployed URL or real keys.

## How to run it

1. Start the app on port 3100. The first run creates `data/keshderma.db` with the starter content and local staff logins; later runs apply new migrations.

   ```bash
   pnpm dev
   ```

2. Start again from a fresh database if earlier runs left data behind.

   ```bash
   pnpm db:reset
   ```

3. Run the checks. Run one Playwright process at a time.

   ```bash
   pnpm typecheck && pnpm lint && pnpm test
   pnpm test:e2e
   ```

   To test against a separate dev server, set `E2E_BASE_URL`. Playwright then reuses that server and doesn't start its own:

   ```bash
   NEXT_PUBLIC_SITE_URL=http://localhost:3101 pnpm exec next dev --port 3101
   E2E_BASE_URL=http://localhost:3101 pnpm test:e2e
   ```

## What each workstream built

All six workstreams finished on 14 Nov. Each section lists what it built, how it was verified, and what is still open.

### 1. Marketing: done 14 Nov (agent `ab3693e0f803d467c`)

- **Built:**
  - The home page, with all 12 sections in the plan's order plus MedicalClinic and FAQPage JSON-LD.
  - Pages: about, doctor (Physician JSON-LD), hair-care, skin-care, hair-skin-tests, gallery (masonry and lightbox) and contact.
  - Legal pages: privacy, terms, refund-policy and medical-disclaimer.
  - The enquiry form: works without JavaScript, has a honeypot, rate limit and Turnstile, and alerts the front desk.
  - The map loads only after a tap.
  - The admin media library, with alt text in both languages.
- **Verified:**
  - 22 unit tests.
  - `tests/e2e/marketing.spec.ts` passed 15 tests, with 1 skipped by design.
  - All 24 page and language combinations checked at 360px and 1280px: no console errors, no overflow, one h1 each.
- **Open items:**
  - The gallery is empty until photos are uploaded.
  - Deleting a media item that a page uses leaves a broken image; the delete dialog warns about this.

### 2. Conditions and treatments: done 14 Nov (agent `a8eada49f2e5b4f3c`)

- **Built:**
  - Seed of 8 conditions and 6 treatments in English and Hindi. Every row is published and flagged for doctor review, and re-running the seed never overwrites admin edits.
  - Public pages `conditions/`, `conditions/[slug]`, `treatments/` and `treatments/[slug]`, with city-targeted titles, look-alike comparison cards, FAQs and JSON-LD.
  - Admin page editor at `/admin/content/pages`, with the `?review=1` queue, "Mark reviewed by doctor", "Create Hindi version", and publish and delete.
- **Verified:**
  - 22 schema unit tests.
  - `tests/e2e/content.spec.ts` passes. The admin edit test runs on desktop only.
- **Lead follow-up done:**
  - Added the `contentReview` permission (owner and doctor).
  - The admin `Select` no longer clips text at custom heights.
  - Added notes to the architecture doc.
- **Open items:**
  - The Hindi copy needs a native speaker and the doctor to review it.
  - Some SEO descriptions run over 160 characters.
  - Unknown slugs return a 200 `noindex` page to browsers rather than a hard 404. This is a Next 16 streaming limitation.

### 3. Blog and SEO: done 14 Nov (agent `aa332cf60a6940c29`)

- **Built:**
  - Blog list, category pages and search, with path-based pagination (`/blog/page/2`).
  - Post page with table of contents, reading progress, FAQ, author box, disclaimer, share links, related posts and a booking CTA, plus BlogPosting, FAQPage and breadcrumb JSON-LD and hreflang.
  - Admin blog editor (Tiptap, image upload, SEO preview, scheduling, Hindi copy) and categories.
  - `sitemap.ts`, `robots.ts`, Open Graph images, and the publish-scheduled cron route.
  - Seed of 6 categories and 7 English and 4 Hindi posts in `src/lib/db/seed/starter.json`.
  - `LatestPostsSection` and `RelatedPostsForTopic` render real posts.
- **Verified:**
  - `tests/e2e/blog.spec.ts` passed 20/20, including a no-JavaScript run.
  - New listing unit tests.
- **Open items:**
  - Open Graph images use Latin text only; Hindi posts show their English title.
  - Unknown slugs return a 200 `noindex` page.
  - Enter the doctor's real registration number; the author box hides it while it's a placeholder.

### 4. Appointments: done 14 Nov (agent `aba75e7fcd91401ba`)

- **Built:**
  - Public booking, the manage page (reschedule, cancel, `.ics`), cron routes for reminders and expiring holds, and the WhatsApp status webhook.
  - Admin appointments (list, day and week calendar, detail, walk-in, CSV), patients, schedule and holidays, services and the messages log.
- **Verified:**
  - 68 unit tests and 6 database tests, including the parallel-booking race.
  - `tests/e2e/booking.spec.ts`, which passes on phone and desktop.
- **Open items:**
  - Two bookings for the same time can't both succeed: a database trigger refuses the second, and callers report it as "taken".
  - `notification_log.payload.buttonUrlSuffix` stores the signed manage token so messages can be retried. Consider redacting it at rest.
  - Google Calendar and live WhatsApp delivery are untested without keys.

### 5. Payments: done 14 Nov (agent `a335eba397c3096c6`)

- **Built:**
  - Pay page, checkout with a development simulator and the hosted 2G fallback, webhook (idempotent), callback and invoice downloads.
  - Admin payments, payment links, invoices, desk payments, refunds (owner only), daily totals and CSV exports.
- **Verified:**
  - 46 unit tests (GST, numbering, signatures, idempotency, CSV) plus an invoice PDF font test.
  - The patient and webhook end-to-end tests pass.
  - The admin end-to-end tests passed on 10 Nov but could not be re-run on 14 Nov while the site was returning 500s.
- **Lead follow-up done:** invoice PDFs now use Noto Sans and Noto Sans Devanagari (`src/lib/invoices/fonts/`), so "₹" and Hindi names print.
- **Open items:**
  - Nothing has run against live Razorpay.
  - Questions for the accountant: whether fees exclude GST when a rate is above zero, place of supply for video consultations, and the "Bill of Supply" title for exempt invoices.
  - Hindi WhatsApp templates need Meta approval before Hindi sends succeed.

### 6. Feedback: done 14 Nov (agent `ad860aa391021f3f6`)

- **Built:**
  - Testimonials page with Google reviews and a fallback, the before/after results page, and the post-visit feedback form.
  - Admin feedback moderation (approve, feature, manual entry with YouTube, Google sync status).
  - Admin before/after: Publish stays disabled until consent has a date, a scope and a signed form. Withdrawing consent unpublishes the case, deletes its public files and writes an audit row. Uploads go through a route handler.
- **Verified:**
  - 81 unit and database tests. The database refuses to publish a case without consent, in seven variants.
  - `tests/e2e/feedback.spec.ts` passed 10/10 on phone and desktop.
- **Lead follow-up done:**
  - `cn()` now resolves conflicting text, background and border colours.
  - `StarRating` stars no longer squash.
  - Hindi text is never letter-spaced.
  - New `removePrivate()` helper in `src/lib/storage.ts`.
- **Open items:**
  - Live Google reviews are untested; they need the API key and Place ID.
  - Manual testimonial entry and editing were not clicked through in a browser.

### 7. Website text and doctor profile: done 5 Dec

- **Built:**
  - Website text editor at `/admin/content/text`: every string in `src/messages`, about 1,400 per language, grouped by page and section, with English and Hindi side by side, search, list editing (add, remove, reorder) and "Original" to go back to the shipped text. Stored in `site_text` (migration `0006_site_text.sql`), laid over the message files by `dictionaryFor()`.
  - Doctor profile at `/admin/content/doctor`: name, degrees, title, photo upload, years, languages, registration, biography, plus the Doctor page's position, expertise, education, research, interests, awards and philosophy. Saving also updates the clinic's doctor name (used by the patient app).
  - Under the doctor's name, on the home page and the Doctor page, a short degrees line built from the qualifications (`src/lib/postnominals.ts`).
  - Both screens need the `content` permission (owner, doctor, editor) and write to the audit log.
- **Verified:**
  - `tests/unit/content/site-text.test.ts`: every shipped string, in both languages, passes the editor's own checks unchanged; placeholder, plural, list and identifier rules.
  - `tests/db/site-text.test.ts`: the actions as editor and reception, nothing saved when one value is wrong, photo addresses limited to `/uploads/` and `/images/`.
  - `tests/e2e/site-text.spec.ts` (desktop): an edit inside a cached part of the home page shows straight after saving, and "Original" restores it.

## Contracts between workstreams

- **Booking to payments:**
  - `src/lib/payments/index.ts` provides `createOrderForAppointment`, `refundForCancellation` and `listAppointmentDocuments`.
  - `src/components/payments/CheckoutPanel.tsx` takes the props documented in the payments brief.
- **Payments to booking:** `src/lib/booking/lifecycle.ts` provides `confirmAppointmentAfterPayment`, which returns confirmed, already, conflict or not_found.
- **Shared components:**
  - `TestimonialsSection`, `ResultsTeaser`, `GoogleRatingBadge`, `LatestPostsSection` and `RelatedPostsForTopic` have fixed props.
  - Each renders nothing until its data exists.
- **Links:**
  - Pages link to `/{locale}/book?service=<slug>`.
  - The pay page is `/{locale}/pay/{ref}`.
  - The manage page is `/{locale}/appointment/{token}`.

## Before launch

People, not code, need to do these:

1. **Accounts and keys:** Razorpay (test, then live after KYC), Meta WhatsApp templates in English and Hindi, an SMTP mailbox, Google Places and Calendar, and Turnstile. See the README's "Going live" section. The app deploys to the Plesk server shared with rnch.org on every push to `main` ([deploy/README.md](../deploy/README.md)).
2. **Clinic facts:** the doctor's full name, qualifications, registration number and photo; the address, hours and phones; GSTIN; the Google Place ID; real fees and the cancellation policy; gallery photos.
3. **Content review:**
   - The doctor reviews every condition, treatment and blog page; each is flagged until marked reviewed.
   - A native speaker reviews the Hindi.
   - Replace the sample testimonials with real, consented ones.
4. **Accountant:**
   - Whether fees exclude GST when a service has a rate above zero.
   - Place of supply for video consultations.
   - "Bill of Supply" as the title for exempt invoices.
5. **Live tests with real keys:** Razorpay checkout, webhooks, refunds and payment links; WhatsApp and email delivery; Google Calendar sync; Google reviews.

## Decisions waiting for the owner

- **Rate limits in local tests.** Sign-in allows 8 attempts per 15 minutes and public forms allow 5 submissions per 10 minutes, and every local test run counts against the same limits. Two agents' attempts to clear limit rows from tests were refused by the permission check. `booking.spec.ts` and `feedback.spec.ts` already clear the sign-in limit in `beforeAll`. A development-only switch to relax the limits would make parallel runs reliable; it needs the owner's approval because it touches a security control.
- **Hard 404s for unknown slugs.** Unknown blog, condition and treatment slugs return a 200 page marked `noindex`. A real 404 status needs a slug check in `src/proxy.ts`, or `instant = false` on those routes.
- **Manage-link token at rest.** `notification_log.payload.buttonUrlSuffix` stores the signed manage token so messages can be retried. Consider redacting or encrypting it.

## Known issues and notes

- **Owner two-factor is off locally.** `.env.local` sets `ADMIN_REQUIRE_OWNER_MFA=false`, changed on 14 Nov. The owner end-to-end tests expect it on: run them with `ADMIN_REQUIRE_OWNER_MFA=true` in the test server's environment. Production must keep it `true`, which is also the default.

- **Tailwind scans `src/` only.** On 14 Nov every page returned 500 twice. The first time, Tailwind scanned Playwright failure snapshots containing an escaped arbitrary-value class. The second time, it scanned this file, which quoted that class.
  - `globals.css` now imports Tailwind with `source("../")`.
  - Playwright writes to `.tmp/test-results`.
  - Keep literal arbitrary-value class names out of comments and messages in `src/` unless the class is meant to be generated.
- `signInOwner()` reuses the owner's verified two-factor factor, so test runs don't reset each other's factor.
- Port 3000 is used by another app on this machine, so this project runs on 3100.
- Every admin `layout.tsx` and `page.tsx` exports `instant = false`.
- Request-time reads on public pages, such as the pay page, need `await connection()` inside a Suspense boundary.
- The booking engine applies a 2-hour lead time, so late in the day only the evening slots show. This is expected.
- Open Graph images use Latin text only; the image renderer can't shape Devanagari.
- **Differences from the plan:**
  - Next.js 16 instead of 15.
  - Custom i18n instead of next-intl, because next-intl did not work with Cache Components.
  - A hand-built admin UI kit instead of shadcn, FullCalendar and TanStack Table.
  - Blog pagination uses paths (`/blog/page/2`), not query strings.
- The Ayurtrends reference site could not be fetched, so the blog category filter follows the common chip pattern.
