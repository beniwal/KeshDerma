# Handover: iOS and Android apps

Written 15 Nov 2026, during the chat that planned the mobile apps, built both of them, prepared them for the stores, shipped the admin app as an APK and deployed the API. **If you are picking this up in a new chat, read "Pick up here" first.** Deploy and server details are in [CHAT-HANDOVER.md](CHAT-HANDOVER.md) and [deploy/README.md](../deploy/README.md).

## Pick up here (latest: 12 Dec 2026)

**The site moved to https://www.keshderma.com (12 Dec 2026).**
- `keshderma.scriptertech.net` now serves Plesk's default certificate, so builds 1 and 2 of the admin app can't connect. They fail with a connection error.
- Commit `18bab03` points both apps at `https://www.keshderma.com`. Use the `www` form: `keshderma.com` redirects to it, and a redirect can break sign-in.
- On the server the app still sits under the Plesk domain `keshderma.scriptertech.net`. The folder and the `DOMAIN` deploy variable keep that name.

**The website's search engine (SEO) pass is live (12 Dec 2026).** It changes the website only. Neither app needs a new build, and build 3 below is still the one to use.
- **Commits:**
  - `e302900` is the SEO pass itself.
  - `2a344e4` follows it and drops two keyword phrases that read as medical-advertising claims ("best ayurvedic doctor for skin" and "ayurvedic dermatologist").
  - `bbd6058` fixes a fault the live check found. Every blog category page had two `h1`s, because the loading placeholder repeated the page heading in the HTML that crawlers read. The placeholder's title is now a hidden paragraph, and `tests/e2e/blog.spec.ts` checks that a category page has exactly one `h1`.
  - All three deploys passed: [run 48932486631](https://github.com/beniwal/KeshDerma/actions/runs/48932486631), [run 48932584326](https://github.com/beniwal/KeshDerma/actions/runs/48932584326) and [run 48934585940](https://github.com/beniwal/KeshDerma/actions/runs/48934585940).
- **The API contract is unchanged.** `pnpm contract:check` passes.
- **Database:**
  - Migration `0007` adds a `seo_keywords` column to `content_pages` and `blog_posts`. No `/api/v1` endpoint returns pages or posts, so the apps never see it.
  - The deploy also applied the content release `2026-12-seo` (`src/lib/db/seed/releases/`). It added 4 condition pages and 6 articles in English and Hindi, and new titles, descriptions and extra FAQs on existing pages. Staff edit these on the website, as before (blog and pages stay off the admin app).
- **Crawler rules that touch `/api` don't affect the apps:**
  - `robots.txt` now disallows `/api/`.
  - `/api/*` responses carry `X-Robots-Tag: noindex, nofollow` (set in `next.config.ts`).
- **The language redirect changed, also without affecting the apps.** A bare path such as `/` now gets a 307 with `Vary: Accept-Language, Cookie` (before: 308). The apps call `/api/v1/...` directly, which the proxy skips.
- **New admin fields on the website only:**
  - a Keywords field in the page and blog post editors;
  - Admin → Settings → Website → Search engines, with the Google and Bing verification codes and site-wide keywords.
- **Details:** see `docs/ARCHITECTURE.md` → "Search engines".

**Deployed:** all the app work is on `main` and live.
- `main` is at `bbd6058`, and its [deploy run](https://github.com/beniwal/KeshDerma/actions/runs/48934585940) passed its checks and deployed.
- `https://www.keshderma.com/api/v1/meta` answers.
- The deploys' builds ran the database set-up, which applies the migrations, now up to `0007`. `0002` and `0003` weren't checked separately. The effects of `0007` and the SEO release were checked on the live site: the new pages load, and the new titles and keywords show.

**Branches:**
- `apk` is at `2a344e4`. `main` is ahead by the blog heading fix and these handover updates. Both are website or docs only, so `apk` doesn't need them. Builds 1–3 predate the SEO pass, which is fine because the pass changed nothing the apps use.
- **A push to `apk` builds the admin APK** (`.github/workflows/android-apk.yml`). **A push to `main` deploys** the website and API.
- For changes to the app alone, push to `apk`. Merge into `main` only when the server should change too.
- The local repo is on `main`. `docs/CHAT-HANDOVER.md` is the owner's file and stays uncommitted.
- Commit messages carry no Claude attribution (the owner's global rule). To push, use `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push`; plain `git push` gets a 403.

**The owner's latest decision:** staff get the **admin app as an APK** (Android only), not through Google Play for now. The patient app and store submission wait for the clinic's accounts.

**The admin APKs:**
- **Build 1:** `~/Downloads/keshderma-admin-1.0.0-1.apk`. **Don't hand it out.** It opened on the two-factor code screen instead of email and password: expo-router's fallback picked `mfa` ("Problems hit", item 17).
- **Build 2** ([run 43703275951](https://github.com/beniwal/KeshDerma/actions/runs/43703275951)) has the fix and the clearer "server isn't ready" message. It is `~/Downloads/keshderma-admin-1.0.0-2.apk`. **Don't hand it out:** it still points at the old address, which no longer connects.
- **Build 3** ([run 48926628105](https://github.com/beniwal/KeshDerma/actions/runs/48926628105)) points at `https://www.keshderma.com` and includes the website changes up to 6 Dec. It is `~/Downloads/keshderma-admin-1.0.0-3.apk`, signed with the clinic's key (the build checks this), and installs over builds 1 and 2. **Use this one.** It hasn't been tried on a phone yet.
- **Signing key:**
  - The key is `~/env-files/keshderma-admin-android.p12`; its alias and password are in `keshderma-admin-android.txt` beside it.
  - Copies are in the repo secrets `ANDROID_ADMIN_KEYSTORE` and `ANDROID_ADMIN_KEYSTORE_PASSWORD`.
  - The owner was asked to back it up. If it is lost, every phone has to uninstall the app and install a new one.
- **Downloading a build:** `gh api repos/beniwal/KeshDerma/actions/artifacts/<artifact id>/zip > file.apk`. The artifact is the bare APK; find its id with `gh api repos/beniwal/KeshDerma/actions/runs/<run id>/artifacts`. **Don't use `gh run download`:** it unpacks the APK into the folder like a zip.
- **Installing, updating, and what the APK can't do yet:** see [STORE-SUBMISSION.md](STORE-SUBMISSION.md), section 13.

**The admin app on the owner's iPhone (16 Nov):**
- **It runs in Expo Go, as a test drive only.** It is not an installed app.
  - Start the server: `cd mobile/apps/admin && CI=1 npx expo start --go --lan --port 8081`.
  - On the iPhone, on the same Wi-Fi, open `exp://<this Mac's IP>:8081` in Safari (the IP was `192.168.1.6`; check with `ipconfig getifaddr en0`).
  - The owner confirmed it opens and "looks working". No screen-by-screen test has been done.
- **Expo Go needs an Expo sign-in on both sides.** The owner made a free Expo account, `polarambeniwal`, and is signed in on the iPhone and in the CLI on this Mac (`npx expo whoami`). `EXPO_OFFLINE=1` does not get past the check.
- **The dev server rewrites `mobile/apps/admin/tsconfig.json` and deletes `expo-env.d.ts` on start.** Restore both afterwards: `git checkout -- mobile/apps/admin/expo-env.d.ts mobile/apps/admin/tsconfig.json`.
- **A real installed iPhone app needs Apple signing.** The owner has not chosen a route yet:
  - an Apple Developer account (US$99 a year; an individual one is enough for the owner's and staff phones), then an EAS build with the Expo account (STORE-SUBMISSION.md, section 6); or
  - a free Apple ID with Xcode on this Mac (about 30 GB; the disk now has about 150 GB free), where the app expires every 7 days.
- **Open question from the owner:** "the APK on Android and the iOS one show different options in the back office".
  - Both run the same code (`main` and `apk` are the same commit).
  - Likely causes: a different staff role on each phone (the menu follows permissions), or a comparison with the website, which has more by design.
  - The owner was asked for the account used on each phone and which options differ. No answer yet.

**Live settings that affect the app:**
- **`ADMIN_REQUIRE_OWNER_MFA` is off in the live env** (the deploy warns about it). The owner signs in with email and password only, on the website and in the app. Recommended: set up two-factor for the owner, then turn it back on.
- **No Razorpay keys on live** (`/api/v1/meta` shows no key). Payment links and online payment won't work until they're set. Desk payments do.
- **No Expo project or Firebase yet, so no push alerts.** The Expo account now exists (`polarambeniwal`); the projects don't. The app's Settings says alerts aren't set up.
  - To add them to the APK: create the Expo project and put its id in `PROJECT_ID`.
  - Then add a step to `android-apk.yml` that writes `google-services.json` from a new secret and sets `GOOGLE_SERVICES_JSON` to its path.
  - Then upload the FCM key to Expo (STORE-SUBMISSION.md, section 3).
- **No MSG91 yet,** so patients can't sign in on live. The patient app isn't being shipped yet anyway.

**Next, in order:**
0. **Settle the "different options" question** above, then get the owner's choice of route for the installed iPhone app.
1. **Test build 2 on a staff Android phone** (the owner has tried an APK on Android; which build and what was tested is not known) against live (real data, so use real staff accounts):
   - sign-in with each role;
   - Today, an appointment's actions, a walk-in, patients, enquiries, a desk payment, feedback, the messages log;
   - Settings → phones signed in, then signing that phone out from the website (Settings → Staff).
   - Fix what turns up; a push to `apk` builds the next APK.
2. **Share the APK with staff** (Google Drive, email or WhatsApp). The install steps are in STORE-SUBMISSION.md, section 13.
3. **Push alerts:** the Expo account and Firebase, then the workflow change above.
4. **Then the longer list** in "Next steps" below: the patient app, MSG91, the owner's review of the privacy text, and the stores.

## What the owner decided

- **Two native apps built with Expo** (React Native, TypeScript): an **admin app** for staff and a **patient app**.
- **The admin app covers daily operations only.** That means:
  - the dashboard, appointments (list, calendar, detail, actions, walk-ins), patients, enquiries, payments (desk payments, payment links, receipts), feedback moderation and the messages log;
  - push alerts.
  - Blog, pages, media, before/after cases and settings stay on the website.
- **Patients sign in with an SMS code** to their phone number. There is no SMS provider yet. India needs DLT registration, and the plan suggests MSG91.
- **Build order:**
  - Phase 1: API foundation (done).
  - Phase 2: admin endpoints, push and the admin app (built; device testing next).
  - Phase 3: patient sign-in and the patient app (built; device testing next).
  - Phase 4: store submission (prepared in code; the rest needs the clinic's accounts). **The step-by-step guide is [STORE-SUBMISSION.md](STORE-SUBMISSION.md).**

The full plan is at `/Users/admin/.claude/plans/review-a-possibility-of-peppy-shore.md` (outside the repo). The parts that matter are repeated here.

## Where things stand

| Part | State |
|---|---|
| Phase 1: API foundation | **Done and tested** |
| Phase 2: shared admin functions (web switched over) | **Done and tested** |
| Phase 2: `/api/v1/staff/*` endpoints | **Done and tested** |
| Phase 2: staff push (Expo) | **Done and tested** |
| Phase 2: mobile workspace and contract sync | **Done and tested** |
| Phase 2: Expo admin app | **Built**: type-checks, lints, bundles for iOS and Android, and expo-doctor passes. **Not yet run on a phone** |
| Phase 3: patient sign-in and API | **Done and tested** (see "Phase 3 backend") |
| Phase 3: Expo patient app | **Built**: type-checks, lints, bundles for iOS and Android, expo-doctor passes, and a smoke test against a live server passed. **Not yet run on a phone** |
| Phase 4: store submission | **Prepared in code** (icons, splash screens, build and submit settings, App Review access, staging demo data, a release workflow, store text and privacy answers). **Waiting for the accounts**; then follow [STORE-SUBMISSION.md](STORE-SUBMISSION.md) |
| Admin app as an APK (no store) | **Working pipeline**: pushes to `apk` build a signed APK (`.github/workflows/android-apk.yml`; STORE-SUBMISSION.md, section 13). Build 1 had the sign-in screen bug; build 2 has the fix. **Not yet tried on a phone against live** |
| Mobile API on live | **Deployed** 15 Nov 2026 (`main` at `0db9c58`) |

**Last check:**
- **After the SEO pass (12 Dec 2026):**
  - `pnpm typecheck`, `pnpm lint` and `pnpm contract:check` are clean.
  - `pnpm test` passes **718 tests**.
  - The blog, content and marketing e2e specs pass under `next dev`. The cron test needs `CRON_SECRET` exported from `.env.local`; without it the test uses a built-in default and gets a 401.
  - `mobile/` was not re-checked, because nothing in it changed.
  - **Live check after `bbd6058` (read-only GET requests, no e2e against production, because e2e writes to the database):**
    - All 129 sitemap URLs return 200.
    - Every page has a title, description, keywords, canonical and `x-default` hreflang, and no title is repeated.
    - The expected JSON-LD types are present, and each blog category page now has one `h1`.
    - `robots.txt`, `llms.txt`, the favicon, the 307 language redirect and the `/api` noindex header are all correct.
- After the Phase 4 preparation: `pnpm typecheck`, `pnpm lint` and `pnpm test` are clean: **406 tests pass** (the 340 from before plus 66 new). `pnpm contract:check` passes.
- **The full e2e suite passes under `next dev`.** The payments spec needs a warm server and a matching `NEXT_PUBLIC_SITE_URL` (see "Problems hit", item 6).
- **`mobile/`:**
  - `pnpm -r typecheck`, `pnpm -r lint` and `pnpm -r test` pass (16 tests in the shared package).
  - Both apps bundle for iOS and Android (`pnpm --filter keshderma-admin bundle:check` and `pnpm --filter keshderma-patient bundle:check`).
  - `npx expo-doctor` passes all 20 checks in both apps.
  - `expo prebuild` into throwaway copies produced the expected native projects (permissions, splash, notification icon, privacy manifest, iPhone only).
- **Smoke tests against a live dev server, using the apps' own API client:**
  - **Admin:** sign-in, a walk-in (sent twice, booked once), mark arrived, every list endpoint, push preferences, devices, an expired token refreshing, cancel, sign-out.
  - **Patient:**
    - sign-up with an SMS code (read from the dev log), services in Hindi;
    - an online booking held with a working payment page link;
    - switching to pay at the clinic, reschedule, the calendar file, cancel;
    - a profile update, then account deletion, after which the session is revoked.

## What was built

### Phase 1: API foundation

- **Migration `drizzle/0002_app_sessions.sql`** only adds tables, so it is safe for live:
  - `app_sessions`: signed-in phones;
  - `api_idempotency`: replay protection.
  - (Since the move to MySQL, all of these are part of the single baseline migration `drizzle/0000_init.sql`.)
- **Staff rules without cookies:** `src/lib/auth/staff-core.ts` (`loadStaff`, `PERMISSIONS`, `can`, `doctorScope`, `needsMfa`). `src/lib/auth/staff.ts` keeps the cookie and redirect wrappers and re-exports these.
- **Shared sign-in pieces:** `src/lib/auth/sign-in.ts` (`verifyStaffPassword`) and `src/lib/auth/mfa.ts` (`beginMfaEnrollment`, `checkMfaCode`), used by both the website and the API.
- **App sessions:** `src/lib/auth/app-sessions.ts`.
  - Refresh tokens are stored as hashes and change on every refresh. An old token presented after a 60-second retry window revokes the session.
  - Staff sessions last 7 idle days and 30 days at most; patient sessions 180 days, sliding.
  - Also here: listing devices, revoking, and push tokens and preferences.
- **API runtime:** `src/lib/api/v1/`:
  - `handler.ts`: `withApi()`, which every route must use (a test enforces it);
  - `http.ts`: `ApiError`, `ok`, `okPage`, `parse`, `queryOf`;
  - `auth.ts`: Bearer auth;
  - `tokens.ts`: JWTs;
  - `idempotency.ts`, `version.ts` (426 gate), `cache.ts` (`invalidateTags`);
  - `payment-errors.ts`, `staff-views.ts` (row → response mappers).
- **Contract:** `src/lib/api/v1/contract/{common,auth,staff}.ts`. Pure zod and types; ESLint blocks any other import there.
- **Website:** Settings → Staff now lists signed-in phones with a revoke button. Deactivating someone and password changes revoke their app sessions.
- **Docs:** [ARCHITECTURE.md](ARCHITECTURE.md) has a "Mobile API" section with the rules for v1 handlers.

### Phase 2 backend: shared functions, so the website and the API can't drift apart

The website's pages and actions now call these:

| Module | Contents |
|---|---|
| `src/lib/admin/dashboard.ts` | `getDashboard(user)` |
| `src/lib/booking/staff-ops.ts` | Visibility, `getAppointmentDetail`, `runAppointmentOp`, `cancelAsStaff`, `rescheduleAsStaff`, `saveAppointmentNotes`, `createStaffBooking`, staff availability |
| `src/lib/patients/admin.ts` | List, detail, `updatePatientContact`, `canEditPatients` |
| `src/lib/enquiries/admin.ts` | List, counts, detail, `assignableStaff`, `updateEnquiry` |
| `src/lib/feedback/moderation.ts` | Queue, counts, `moderateTestimonial` |
| `src/lib/notify/admin.ts` | Messages log, `maskPayload`, retry |
| `src/lib/payments/admin.ts` | `listPayments(user, …)` and `dailyTotals(user, …)` now take the user (they used to read the cookie); new `getPaymentDetail` |
| `src/lib/payments/errors.ts` | Staff error messages for payment failures |
| `src/lib/after.ts` | `runAfter`, moved out of `booking/notices.ts` |

**Two enquiry bugs from CHAT-HANDOVER.md are fixed:**
- The "All" tab now really shows every status.
- A name-only search no longer matches every row.

### Phase 2 endpoints (all under `/api/v1/staff`)

| Area | Endpoints |
|---|---|
| Dashboard | `GET dashboard` |
| Appointments | `GET`/`POST appointments` (POST is the idempotent walk-in), `GET appointments/[id]`, `POST …/[id]/status`, `POST …/[id]/cancel`, `POST …/[id]/reschedule`, `PUT …/[id]/notes` |
| Booking lookups | `GET availability?service=…` or `?appointment=…`, `GET services` |
| Patients | `GET patients`, `GET`/`PATCH patients/[id]` |
| Enquiries | `GET enquiries`, `GET`/`PATCH enquiries/[id]`, `GET staff-members` |
| Payments | `GET payments`, `GET payments/totals`, `GET payments/[id]`, `POST payments/desk` (idempotent), `POST payments/links` (idempotent), `POST payments/[id]/resend-link`, `/cancel-link`, `/resend-receipt`, `GET invoices/[id]/url` |
| Feedback | `GET feedback`, `POST feedback/[id]/moderate` |
| Messages log | `GET notifications`, `POST notifications/[id]/retry` |

From Phase 1, also: `GET meta`, `POST staff/auth/{login,mfa/enroll,mfa/verify}`, `POST auth/{refresh,logout}`, `GET staff/me`, `GET`/`DELETE staff/devices[/id]`, and `PUT staff/push-token` (token, on/off and per-kind preferences).

**Tests:** `tests/db/api-auth.test.ts`, `api-staff.test.ts`, `api-push.test.ts`, `api-idempotency.test.ts`, and `tests/unit/api/api.test.ts` (route inventory, enum parity, envelope). Helpers are in `tests/support/app-db.ts` and `tests/support/api.ts`.

### Staff push

- **`src/lib/notify/push.ts`** calls the Expo Push API directly with `fetch`.
  - Each message is logged in `notification_log` with `channel='push'`.
  - Tokens Expo reports as `DeviceNotRegistered` are cleared.
  - `checkPushReceipts()` marks messages delivered or failed.
- **`src/lib/notify/staff-push.ts`** has `pushToStaff({kind, body, …})`:
  - The kinds are `booking`, `payment`, `payment_issue`, `enquiry` and `feedback`.
  - Each kind goes to the roles allowed to act on it; doctors get only their own appointments.
  - Per-phone preferences are respected, and phone numbers are stripped from the text.
- **Where it's called:**
  - `sendStaffAlert` (`booking/notices.ts`);
  - `alertStaff` (`payments/notifications.ts`);
  - the call-back request alert (`actions/enquiry.ts`);
  - the low-rating alert (`actions/feedback.ts`);
  - a new "payment received" alert for payment links and payments with no appointment (`payments/capture.ts`).
- **Receipts cron:** `/api/cron/push-receipts`, every 15 minutes (in `src/lib/scheduler.ts`).
- **New optional env:** `EXPO_ACCESS_TOKEN`, plus `APP_MIN_VERSION_ADMIN`/`_PATIENT` from Phase 1. All three are in `.env.example`.

### Mobile workspace

- **Root wiring:**
  - `scripts/sync-contract.mjs`, run with `pnpm contract:sync` or `pnpm contract:check`. CI now runs the check.
  - `mobile/` is excluded from the root tsconfig and ESLint.
  - `.gitattributes` sets `mobile export-ignore`, so the deploy never uploads it.
- **`mobile/`** is its own pnpm workspace (`pnpm-workspace.yaml`, `.npmrc` with `node-linker=hoisted`, `.gitignore`).
- **`mobile/packages/contract`** is the synced copy. Never edit it; edit `src/lib/api/v1/contract` and run `pnpm contract:sync`.
- **`mobile/packages/shared`:**
  - `src/api.ts`: an API client with refresh one request at a time and sign-out on a revoked session;
  - `src/format.ts`: India time with a fixed +05:30 offset, `formatINR` with Indian grouping, `rupeesToPaise`, `formatPhone`;
  - `src/theme.ts`: brand colours and status tones.
  - Tests are in `test/`: 15 vitest tests covering refresh, sign-out, offline handling, India time and rupees.
- **`mobile/packages/ui`** (`@keshderma/ui`): the UI kit and `SlotPicker`, shared by both apps. It takes optional labels for Hindi (`StatusChip label`, `SlotPicker labels`, `ErrorBox retryLabel/fallback`, `confirm(…, cancelLabel)`). `apps/admin/src/ui.tsx` and `slots.tsx` re-export it.
- **Shared formatting in Hindi:** `formatDate`, `formatDateTime`, `formatCalendarDate` and `relativeDay` take an optional `'hi'` (Hindi day and month names; "आज", "कल").
- **`mobile/apps/admin`**: see "Admin app" below.
- **`mobile/apps/patient`**: see "Patient app" below.
- **CI:** `.github/workflows/mobile-ci.yml` runs on changes to `mobile/**` or the contract: contract check, install, typecheck, lint, test and the bundle check.

### Admin app (`mobile/apps/admin`)

- **Config:**
  - `package.json`: Expo SDK 58, React Native 0.88, TypeScript 6 (SDK 58 wants it), expo-router, React Query, zod, the workspace packages, `@expo/vector-icons`.
  - `app.config.ts`: name "KeshDerma Admin"; placeholder bundle id `com.keshderma.admin` and scheme `keshderma-admin`. `EXPO_PUBLIC_API_URL` (default: the live site) and `EXPO_PUBLIC_STAGING_API_URL` come from the environment; the Expo project id goes in `PROJECT_ID` once it exists.
  - `eas.json` (preview and production), `tsconfig.json` (`@/*` → `src/*`), `eslint.config.js`, `expo-env.d.ts`.
  - `assets/`: store-size icons and splash image (see "Phase 4 preparation").
- **`src/`:**
  - `api.ts`: the client; tokens, install id and server choice in SecureStore; live/staging switch.
  - `auth.tsx`: `AuthProvider` and `useAuth`/`useMe`; sign-in, the two-factor ticket, enrol (opens the `otpauth://` link), start-up, sign-out on a revoked session.
  - `ui.tsx`: the UI kit.
  - `queries.ts`: `useApi(path, query)` and `useAction(fn, refreshPrefixes)`.
  - `push.ts`: registration and `routeForNotification`. Needs the Expo project id; without it, alerts are off and a warning is logged.
  - `lock.tsx`: biometric lock after 3 minutes in the background.
  - `slots.tsx`: `SlotPicker`.
- **Screens (`app/`):**
  - sign-in, two-factor;
  - tabs: Today, Appointments (day by day, upcoming, past, all; search), Patients (search), More (menu gated by permissions; sign out);
  - appointment detail (actions from the API's `actions`, notes, history, payments, messages, call/WhatsApp, share the patient's link), reschedule, cancel (refund % for the owner only);
  - walk-in: service → slot → patient. Opened from an enquiry or a patient, it arrives pre-filled; it sends an Idempotency-Key;
  - patient detail and edit;
  - enquiries list and detail, with follow-up (status, assignee, notes) and "Book an appointment";
  - payments: list, links and daily totals; payment detail (resend or cancel the link, resend the receipt, invoice PDFs through a 10-minute signed link); desk payment; payment link;
  - feedback queue with moderation; messages log with "Send again";
  - settings: alert switches per kind, phones signed in as you (sign one out), and the hidden server switch (`src/server-switch.tsx`: tap the version 7 times, here or on the sign-in screen; it only appears when a staging URL is set).
- **Server changes made for the app (additive):**
  - `GET /staff/me` now returns `session.push_enabled` and `session.push_prefs`.
  - In `PUT /staff/push-token`, `push_token` is optional: leaving it out keeps the token, so the switches can change on their own.
- **Deliberately not in the app:** refunds (the owner does them on the website), and blog, pages, media, before/after cases and settings, as agreed.

### Phase 3 backend (patients)

- **Migration `drizzle/0003_patient_sign_in.sql`** only adds things: the `otp_challenges` table and `patients.deleted_at`.
- **Sign-in codes:**
  - `src/lib/notify/sms.ts`: MSG91's OTP API with your own code (`MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID`).
    - Without keys, development prints `[sms] Sign-in code for +91…: 123456` in the server log, and production answers 503 `otp_unavailable`.
    - The code is never written to the messages log.
    - **Check MSG91's current API and the DLT template wording when the account exists.**
  - `src/lib/patients/otp.ts`:
    - Codes take 6 digits, last 10 minutes and allow 5 tries; a new code cancels the old one.
    - Indian mobiles only (`+91[6-9]…`).
    - Sending limits: per number (1 per 30 s, 5 per hour, 10 per day), per IP (20 per hour) and per install (10 per hour), plus a clinic-wide daily cap (`SMS_DAILY_CAP`, default 300).
    - The App Review number (`APP_REVIEW_PHONE` + `APP_REVIEW_OTP`) gets a fixed code and no SMS. See "Phase 4 preparation" for how its bookings are kept quiet.
  - Sign-up uses a 15-minute registration ticket (`signRegistrationTicket` in `tokens.ts`).
- **Account deletion:** `src/lib/patients/account.ts` (`deletePatientAccount`).
  - Upcoming visits are cancelled under the policy, with staff alerted.
  - Name and email are cleared and the phone becomes `+999…`, which frees the number.
  - Sessions are revoked and codes deleted.
  - Visits, payments and invoices are kept.
  - `sendPatientNotice` skips deleted patients.
- **Patient side of booking:** `src/lib/booking/patient.ts` has the list, ownership-checked lookup, move options, and `switchHeldToClinic`. The latter is moved out of `book/actions.ts`, and the website uses it too.
- **Patient push:** `src/lib/notify/patient-push.ts`, in English and Hindi, with the clinic, day and time only.
  - It is called from `sendPatientNotice`, the first receipt (`sendPaymentReceipt`) and refund notices.
- **Audit:** `audit()` accepts `patientActor(id)`, which has no user row. **Never pass an actor to lifecycle functions for patient actions**: in `lifecycle.ts` any actor means staff rules.
- **Endpoints:**

  | Group | Endpoints |
  |---|---|
  | Sign-in (`/api/v1/patient/auth/`) | `POST otp/request`, `POST otp/verify` (returns `ok` with tokens, or `register` with a ticket), `POST register` |
  | Profile (`/api/v1/patient/`) | `GET`/`PATCH`/`DELETE me` |
  | Appointments (`/api/v1/patient/`) | `GET`/`POST appointments` (POST is idempotent, max 6 per 10 minutes), `GET appointments/[id]` (with `actions`, `policy`, `pay_url`, `calendar_url`, receipts), `GET …/[id]/availability`, `POST …/[id]/cancel`, `/reschedule`, `/pay-at-clinic` |
  | Push (`/api/v1/patient/`) | `PUT push-token` |
  | Public (`/api/v1/public/`) | `GET clinic`, `GET services`, `GET services/[slug]/availability` (each takes `?locale=en|hi`) |
  | Shared | Patients refresh and sign out through `/api/v1/auth/refresh` and `/logout` like staff |

- **Payment in the patient app opens the website's `/[locale]/pay/<ref>` page in the in-app browser** (`pay_url`). It is the same Razorpay checkout the website uses, UPI included. When the browser closes, the app reloads the appointment. No native Razorpay SDK, so no custom native code. The planned `payment-order`/`verify` endpoints were dropped as unneeded.
- **Clean-up cron:** `/api/cron/app-maintenance` (`src/lib/api/v1/maintenance.ts`), now hourly at minute 40. It purges old codes, idempotency rows and ended sessions, and cancels App Review bookings.
- **Tests:** `tests/db/api-patient.test.ts` (13, with the App Review account).
- **Website pages:**
  - `/[locale]/account/delete` (English and Hindi; Google Play requires a deletion page). It uses `LegalPage` with the new `accountDeletion` text in `src/messages/*/pages.json`, and it is in the sitemap.
  - **The privacy policy has a new "The KeshDerma apps" section** (SMS codes, push through Expo/Apple/Google, deletion). **The owner should review it**, like the rest of the policy.

### Patient app (`mobile/apps/patient`)

- **Config:**
  - Same SDK and versions as the admin app, plus `expo-localization`.
  - `app.config.ts`: name "KeshDerma Clinic"; placeholder bundle id `com.keshderma.patient` and scheme `keshderma`; `EXPO_PUBLIC_API_URL`, and `PROJECT_ID` once the Expo project exists.
  - `eas.json`, and its own icons (see "Phase 4 preparation").
- **`src/`:**
  - `strings.ts`: every word in English and Hindi, typed so Hindi can't miss an entry, with wording taken from the website.
  - `lang.tsx`: the language comes from the profile, else the saved choice, else the phone's language. Also `errorText`, which translates known API error codes.
  - `api.ts`, `auth.tsx` (number → code → name for new numbers; profile update, sign-out, delete), `queries.ts`, `push.ts`, `slots.tsx` (SlotPicker in the chosen language).
- **Screens (`app/`):**
  - **Home**, which works without signing in: next appointment, "Book an appointment", the clinic's address with call, WhatsApp and directions, opening hours, services.
  - **My appointments:** upcoming and past.
  - **Profile:** language switch, privacy and terms links, sign out, delete account.
  - **Sign-in:** `sign-in` → `code` (iOS and Android SMS autofill, resend after 30 s) → `register`.
  - **`book`:** consultation → mode → time → how to pay → concern → consent. Online payment opens `pay_url` in the in-app browser.
  - **`appointment/[id]`:** pay now or pay at the clinic instead (while held), details, add to calendar, change the time, cancel (with the refund rule), receipts, call the clinic. After the payment page closes, it re-checks every 3 s for up to 30 s.
  - **`appointment/reschedule`** and **`profile-edit`**.
- **Not in the app:** video calls (the clinic sends a link on WhatsApp, as today), and the website's articles and blog (the Profile tab links to the website).

### Phase 4 preparation (store submission)

The runbook for the rest, with store text, privacy answers and review notes, is [STORE-SUBMISSION.md](STORE-SUBMISSION.md).

- **Icons and graphics:** `node scripts/app-icons.mjs` makes everything from the emblem master that `scripts/brand-assets.mjs` produces. The script clips two letter tops of the wordmark off the bottom of the emblem.
  - `mobile/apps/*/assets/`: 1024 px icon, Android adaptive and themed icons, splash image, notification icon.
  - `mobile/apps/*/store/`: Play's 512 px icon and its 1024 × 500 feature graphic.
  - The patient icon is the emblem on white; the admin icon puts it on a white disc on clinic green.
- **App config (both apps):**
  - `expo-splash-screen` and `expo-system-ui` added (the latter makes "light only" work on Android).
  - The splash screen stays up until the saved sign-in is checked.
  - A notification tapped while the app was closed now opens its screen (`getLastNotificationResponse`).
  - iPhone only (`supportsTablet: false`), so no iPad screenshots or iPad review.
  - The iOS privacy manifest declares the "required reason" APIs the libraries use.
  - Android drops the template's storage and draw-over-apps permissions.
  - Firebase config comes from an EAS file variable (`GOOGLE_SERVICES_JSON`).
  - The patient app no longer declares Face ID (expo-secure-store's default).
  - The Expo project id goes in `PROJECT_ID` (an env var still overrides it).
  - Checked with `expo prebuild` into throwaway copies: the manifests, permissions, splash and Info.plist come out as intended.
- **`eas.json`:** pinned Node 22.19.0 and pnpm 10.33.2; `preview` (internal, channel `preview`) and `production` (auto-increment, channel `production`). Android submissions go to the internal track as drafts. EAS installs from `mobile/`, the workspace root.
- **App Review on live (patient app), in `src/lib/patients/review.ts`:**
  - `isAppReviewPhone`: the review number gets push only, no WhatsApp or email. Its bookings send no staff alerts and make no calendar events.
  - `cancelReviewBookings` (in `maintenance.ts`, run by the now-hourly maintenance cron) cancels its bookings an hour after they're made, without messages.
  - Tested in `api-patient.test.ts`.
- **App Review on staging (admin app):**
  - The hidden server switch is now on the sign-in screen too, since reviewers can't reach Settings before signing in.
  - `pnpm demo-data --staging --reviewer <email> <password>` (`scripts/demo-data.ts`) fills an empty staging database with made-up patients, about 60 appointments around today, desk payments, enquiries and feedback, and creates a front-desk reviewer login.
  - The first run marks the database (`demo_database` setting) and needs zero patients, so it can't touch live. Later runs replace the demo rows, dated from that day.
  - Reminders and feedback requests are marked as sent.
- **Release workflow:** `.github/workflows/mobile-release.yml`, run by hand. It starts preview builds, store builds with auto-submit, or over-the-air updates to either channel, and needs the `EXPO_TOKEN` secret.

## Next steps (in order)

1. **Run both apps on real phones.** This needs the Expo account (an owner to-do). Then, in each of `mobile/apps/admin` and `mobile/apps/patient`:
   1. Set up each app as in [STORE-SUBMISSION.md](STORE-SUBMISSION.md), section 3: `npx eas-cli init`, copy the id into `PROJECT_ID` in `app.config.ts`, and the Android push and iOS signing set-up.
   2. Build with `npx eas-cli build --profile preview --platform all` (register iPhones first with `npx eas-cli device:create`), and install on an iPhone and an Android phone. Check the new icons, the splash screen, and tapping a notification while the app is closed.
   3. **Admin walk-through, with each role** (owner with two-factor, reception, doctor, editor):
      - sign-in, the biometric lock, Today;
      - a walk-in, arrived and completed, reschedule and cancel;
      - patients, enquiries, a desk payment, a payment link;
      - feedback, messages, alerts (book on the website and see the phone buzz), settings, signing out a phone from the website.
   4. **Patient walk-through, in English and Hindi:**
      - sign-up (codes print in the server log until MSG91 is set up), browsing while signed out;
      - booking with "pay at the clinic", booking with online payment (the Razorpay test keys, or the website's mock simulator in development), then "pay at the clinic instead";
      - reschedule, cancel, the calendar file, receipts, push reminders;
      - delete account, then sign up again with the same number.
   5. Fix what turns up. Expect layout, keyboard and SMS-autofill tweaks: nothing could run in a simulator here.
2. **SMS for real:** once MSG91 and DLT are approved, set `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID` in the live env file. **Check MSG91's current OTP API against `src/lib/notify/sms.ts`**, and send a test code.
3. **Owner review:** the new privacy-policy section and the account-deletion page text. Also the open decisions below: shared family phones and session lifetimes.
4. **Staging:** set it up (deploy/README.md) and run `pnpm demo-data --staging --reviewer …` there. See STORE-SUBMISSION.md, section 4.
5. **Phase 4: store submission.** Follow [STORE-SUBMISSION.md](STORE-SUBMISSION.md), sections 5 to 12: the App Review number, screenshots, store listings, privacy forms, review notes, then submitting.

## Owner to-dos (no code; start now, they take weeks)

- **Apple:** an Organization developer account in the clinic's legal name, which needs a D-U-N-S number. Apple guideline 5.1.1(ix) requires healthcare apps to come from the legal entity.
- **Google Play:** an Organization account, the Health apps declaration, the Data safety form, and a Firebase project for push.
- **SMS:** an MSG91 account and DLT registration (entity, sender header, and the OTP template).
- **Other accounts:** an Expo/EAS account, and live Razorpay and WhatsApp keys.
- **Privacy policy:** update it for phone codes, push, Expo/Apple/Google as processors, and account deletion.
- **A staging environment** for App Review (the developer sets it up; STORE-SUBMISSION.md, section 4).

**Decisions still open:**
- **Shared family phones:** `bookAppointment` overwrites `patients.name` on every booking (`src/lib/db/procedures.ts:90`), and one phone code opens every appointment on that number.
- **Session lifetimes:** staff 7 idle / 30 days at most; patients 180 days.
- **Bundle ids, app names and the web address the apps use** (permanent once published; STORE-SUBMISSION.md, section 1). The icons are made from the clinic's logo; replace them if the clinic wants a different design.

## Problems hit in this chat

1. **`next/root-params` crashes vitest** for any code that imports the message dictionaries (the payment templates do). `vitest.config.mts` now aliases it to `tests/support/root-params.ts`.
2. **`revalidateTag` throws outside a Next request**, as in tests. API code uses `invalidateTags()` from `src/lib/api/v1/cache.ts`, which ignores only that one error.
3. **With Cache Components, a GET route handler that never reads the request is prerendered at build time.** `withApi` always reads the headers. `pnpm build` was checked, and no `/api/v1` route is prerendered.
4. **Port 3100 here is `npm run start`** (a local production server the owner started), not `next dev`.
   - A `pnpm build` replaces the `.next` folder under it.
   - It needs a restart to serve new routes.
   - For tests, start a separate server on another port against a copy of the local MySQL database:
     ```bash
     mysql -e 'create database keshderma_copy' && mysqldump keshderma | mysql keshderma_copy
     DATABASE_URL=mysql://…/keshderma_copy ADMIN_REQUIRE_OWNER_MFA=true DISABLE_SCHEDULER=1 pnpm exec next dev --port 3198
     ```
     Then run `E2E_BASE_URL=http://localhost:3198 DATABASE_URL=mysql://…/keshderma_copy pnpm exec playwright test`.
5. **Admin sign-in is rate limited:** 8 attempts per IP and email in 15 minutes, counting successful sign-ins. Repeated e2e runs on the same database trip it. Clear the `rate_limits` table in the copy between runs.
6. **E2E on another port:**
   - Invoice links use `NEXT_PUBLIC_SITE_URL` (`localhost:3100` in `.env.local`), so start the test server with `NEXT_PUBLIC_SITE_URL=http://localhost:<port>`.
   - Open one page first: the first dev compile of `/en/pay/…` can miss the 10-second wait in `payments.spec.ts`.
7. **Under `next start`, forbidden admin pages return HTTP 200** (with the "no access" page shown) instead of 403. Under `next dev` they return 403. This was already the case; access is still denied.
8. **Starting `next dev` directly skips migrations** (`pnpm dev` and `pnpm build` run `scripts/db-setup.ts` first). For a copied database, run `DATABASE_URL=<copy url> pnpm db:setup` before starting the server.
9. **Python scripts with Hindi text fail when piped through a heredoc** (they aren't read as UTF-8). Write the script to a file with `# -*- coding: utf-8 -*-`.
10. **`git mv -k` silently skips untracked files.** Use plain `mv` for new files. (This once overwrote `ui.tsx`; it was recreated in `packages/ui`.)
11. **Expo SDK 58 expects TypeScript 6** (`~6.0.3`); `expo-doctor` flags 5.x.
12. **Scripts with top-level `await`** fail under `tsx` when they import the shared package (it compiles them as CommonJS). Wrap the code in `async function main()`.
13. **No Xcode or Android SDK on this Mac.** The apps can be type-checked and bundled here, but not run in a simulator. Use EAS builds, or Expo Go on a phone for screens that need no custom native code.
14. **`npx expo install <package>` can't add config plugins to `app.config.ts`** (a dynamic config). It prints the plugin to add; add it by hand.
15. **To see what a config change does to the native projects**, prebuild a throwaway copy rather than the app folder (prebuild writes `ios/` and `android/`, and can edit `package.json`):
    ```bash
    cd mobile/apps && rsync -a --exclude node_modules admin/ _pb-admin/ && ln -s ../admin/node_modules _pb-admin/node_modules
    (cd _pb-admin && CI=1 npx expo prebuild --no-install --platform all) && rm -rf _pb-admin   # look before removing
    ```
16. **Database copies for test servers need `DATABASE_URL=<copy url> pnpm db:setup`** (item 8) so their migrations are current.
17. **expo-router's `Stack.Protected` fallback ignores the order of your screens.** When a guarded screen is closed off, it goes to the anchor (`index`), or else to the available route with the *shortest name*. So the first admin APK opened on `mfa` instead of `sign-in`. Always give `Stack.Protected` a `redirectTo`, and guard step screens (like `mfa`) by their own state.

## Useful commands

```bash
pnpm typecheck && pnpm lint && pnpm test      # web app, API and database tests
pnpm contract:sync                           # after editing src/lib/api/v1/contract
cd mobile && pnpm install && pnpm -r typecheck && pnpm -r lint && pnpm -r test
cd mobile/apps/admin && pnpm bundle:check && npx expo-doctor     # full iOS + Android bundle, SDK checks
cd mobile/apps/patient && pnpm bundle:check && npx expo-doctor
cd mobile/apps/admin && npx expo start                         # Expo Go on a phone (push and Face ID need a real build)
node scripts/app-icons.mjs                                     # app icons, splash and store graphics from the logo
DATABASE_URL=<staging db url> pnpm demo-data --staging          # demo clinic on an empty staging database
# Try the API locally (local logins use the password KeshDerma!2026):
curl -s -X POST localhost:3100/api/v1/staff/auth/login -H 'content-type: application/json' \
  -d '{"email":"reception@keshderma.local","password":"KeshDerma!2026","device":{"install_id":"curl-test-1","platform":"other"}}'
```
