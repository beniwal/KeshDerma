# Store submission: KeshDerma Clinic and KeshDerma Admin

How to get both apps from this repo into the App Store and Google Play, and how to release updates afterwards. Background on the apps themselves is in [MOBILE-HANDOVER.md](MOBILE-HANDOVER.md).

| App | Folder | Who gets it | iOS | Android |
|---|---|---|---|---|
| **KeshDerma Clinic** | `mobile/apps/patient` | Patients | Public on the App Store | Public on Google Play |
| **KeshDerma Admin** | `mobile/apps/admin` | Clinic staff only | Unlisted app (link only, never in search) | Internal testing track (staff Google accounts only) |

**Ready in the code:**
- store-size icons, splash screens and Android notification icons;
- build and submit settings (`eas.json`), iPhone-only layout, and the privacy manifest Apple checks;
- the App Review sign-in for the patient app, and the hidden staging switch for the admin app;
- a demo-data script for the staging server;
- a manual GitHub workflow for builds and updates (`.github/workflows/mobile-release.yml`);
- the store text, privacy answers and review notes below.

**What needs people:** accounts, the clinic's decisions, real-phone testing and screenshots.

## 1. Decide first (these can't change after publishing)

- **App names:** "KeshDerma Clinic" and "KeshDerma Admin" today (`name` in each `app.config.ts`).
- **Bundle ids:** `com.keshderma.patient` and `com.keshderma.admin` today (`ios.bundleIdentifier` and `android.package`). They are permanent once an app is in a store. If the clinic owns a domain, the reverse of it is the usual choice (for example `in.keshderma.patient`).
- **The web address the apps use:** `https://www.keshderma.com` since 12 Dec 2026 (`apiUrl` in `app.config.ts`). Use the `www` form: `keshderma.com` redirects to it, and a redirect can break sign-in. The store listings also link to its privacy, terms and account-deletion pages. If the address changes again, an over-the-air update can change the apps' address, but the store listings would need editing too.
- **The two open decisions** in MOBILE-HANDOVER.md: shared family phones, and how long app sign-ins last.

## 2. Accounts (the clinic, 3–6 weeks)

All in the clinic's legal name. Apple requires healthcare apps to come from the organisation, not a person (guideline 5.1.1(ix)).

1. **D-U-N-S number** for the clinic's legal entity (free; Apple's lookup tool links to the request form). Allow 1–2 weeks.
2. **Apple Developer Program, as an Organization** (US$99 a year). Add the developer as an Admin in App Store Connect.
3. **Google Play Console, as an Organization** (one-off US$25). Organisation accounts skip Google's "12 testers for 14 days" rule for new personal accounts. Add the developer as an Admin.
4. **Firebase project** (free) for Android push: add two Android apps with the two package names, and download each `google-services.json`.
5. **Expo account** (free plan is enough to start), as an organisation named for the clinic. Add the developer.
6. **MSG91 and DLT registration**, so patients can sign in. See MOBILE-HANDOVER.md, "Next steps".

## 3. One-time set-up per app (developer)

Run these in `mobile/apps/patient`, then again in `mobile/apps/admin`.

1. **Create the Expo project:** `npx eas-cli login`, then `npx eas-cli init`. Copy the project id it prints into `PROJECT_ID` in `app.config.ts` (it is not a secret), and commit. Push notifications and over-the-air updates need it.
2. **Android push:**
   - On expo.dev → the project → Environment variables, add a **File** variable named `GOOGLE_SERVICES_JSON` with that app's `google-services.json`, for the preview and production environments.
   - Run `npx eas-cli credentials` → Android → production → **Google Service Account → FCM V1** and upload a Firebase service-account key. Expo uses it to deliver push.
3. **iOS signing and push:** the first `npx eas-cli build --platform ios` asks to sign in to Apple and creates the certificates. Say yes when it offers to set up push notifications, which creates the APNs key.
4. **Optional, for the server:** turn on "Enhanced security for push notifications" in the Expo project, create an access token, and set it as `EXPO_ACCESS_TOKEN` in the live env file.

## 4. Staging server and demo data (developer)

App Review must never see real patients.
- The admin app is reviewed on a **staging server** with made-up data.
- The patient app is reviewed on **live**, with a special number (section 5).

1. **Set up staging** as in [deploy/README.md](../deploy/README.md) (the `staging` environment, the `dev` branch, its own port and domain).
   - Give it **no** WhatsApp, MSG91 or Resend keys, and Razorpay **test** keys only.
2. **Add the demo data and the reviewer login** on the staging server, in the app folder:
   ```bash
   pnpm demo-data --staging --reviewer review@<clinic-domain> '<a strong password>'
   ```
   - This adds 12 made-up patients, about 60 appointments (from 10 days ago to 6 days ahead), desk payments, call-back requests and feedback.
   - It refuses to run on a database with real patients.
   - **Run it again the day before each submission,** so "Today" is busy. The demo rows are replaced; anything else is kept.
3. **Point the admin app's hidden switch at staging:** add `"env": { "EXPO_PUBLIC_STAGING_API_URL": "https://<staging domain>" }` to the `production` and `preview` profiles in `mobile/apps/admin/eas.json`, then build.
   - Without it, the switch never appears.
   - To use the switch, tap the version line 7 times, on the sign-in screen or in Settings.

## 5. The App Review number for the patient app (live server)

Set these in the **live** env file and restart:
```
APP_REVIEW_PHONE=+91XXXXXXXXXX
APP_REVIEW_OTP=XXXXXX
```

- **Pick a number the clinic controls that no patient has ever used.** Signing in with a number opens that patient's record, so a real patient's number would show their appointments to the reviewer.
- Nothing is sent to this number, and nobody is messaged about its bookings. Staff get no alerts, and the doctor's calendar is left alone.
- **Its bookings are cancelled an hour after they're made,** so a reviewer never holds a real slot for long. Each booking still takes a real slot until then.
- Apple re-reviews every update, so leave the number set. Change the code if it is ever misused.

## 6. Build and test on phones

```bash
cd mobile/apps/patient     # or mobile/apps/admin
npx eas-cli device:create  # once per iPhone: open the link on the iPhone to register it
npx eas-cli build --profile preview --platform all
```

- **Installing:** EAS emails a link (or shows a QR code). Android installs an APK directly. iPhones must be registered before the build.
- **What to test:** follow the walk-throughs in MOBILE-HANDOVER.md, "Next steps".
- **Screenshots:** take them during this round, on staging with the demo data (section 8).
- **Over-the-air updates:** after a JavaScript-only fix, `npx eas-cli update --channel preview` reaches the installed test builds without a rebuild.

## 7. Store listings (paste-ready)

### KeshDerma Clinic (patient app)

| Field | English | Hindi |
|---|---|---|
| App Store name / Play title (30) | KeshDerma Clinic | KeshDerma Clinic |
| App Store subtitle (30) | Hair & skin care appointments | बाल और त्वचा की देखभाल |
| Play short description (80) | Book and manage appointments at KeshDerma, a hair and skin care clinic. | केशडर्मा क्लिनिक में बालों और त्वचा के परामर्श बुक करें और संभालें। |
| App Store keywords (100) | ayurveda,hair fall,hair loss,dandruff,scalp,skin,acne,pigmentation,dermatologist,appointment | आयुर्वेद,बाल झड़ना,रूसी,त्वचा,मुंहासे,अपॉइंटमेंट,डॉक्टर |
| Category | Medical | |
| Privacy policy URL | `https://<site>/en/privacy` | `https://<site>/hi/privacy` |
| Support / marketing URL | `https://<site>/en/contact` | `https://<site>/hi/contact` |
| Account deletion URL (Play) | `https://<site>/en/account/delete` | |

**Description (English):**

> KeshDerma Clinic is the official app of KeshDerma, a clinic for complete hair and skin care with Ayurveda.
>
> **Book a consultation**
> • Choose a consultation in the clinic or by video, and a time that suits you.
> • Pay online, or choose to pay at the clinic.
> • Add the appointment to your calendar.
>
> **Manage your visits**
> • See your upcoming and past appointments in one place.
> • Change the time or cancel, within the clinic's policy.
> • Get a reminder before your visit.
> • See your payment receipts.
>
> **Simple and private**
> • Sign in with your mobile number and a one-time SMS code. No password to remember.
> • Use the app in English or Hindi.
> • Delete your account at any time from your profile.
>
> **Find the clinic**
> • Address, opening hours and directions.
> • Call or WhatsApp the clinic in one tap.
>
> This app is for booking and managing appointments. It does not give medical advice; your doctor does that at your consultation.

**Description (Hindi):**

> केशडर्मा क्लिनिक ऐप, आयुर्वेद से बालों और त्वचा की सम्पूर्ण देखभाल करने वाले केशडर्मा क्लिनिक का आधिकारिक ऐप है।
>
> **परामर्श बुक करें**
> • क्लिनिक में या वीडियो पर परामर्श चुनें, और अपनी सुविधा का समय चुनें।
> • ऑनलाइन भुगतान करें, या क्लिनिक पर भुगतान चुनें।
> • अपॉइंटमेंट को अपने कैलेंडर में जोड़ें।
>
> **अपनी विज़िट संभालें**
> • आने वाले और पिछले सभी अपॉइंटमेंट एक जगह देखें।
> • क्लिनिक की नीति के अनुसार समय बदलें या रद्द करें।
> • विज़िट से पहले रिमाइंडर पाएँ।
> • भुगतान की रसीदें देखें।
>
> **आसान और सुरक्षित**
> • अपने मोबाइल नंबर और SMS से आए एक बार के कोड से साइन इन करें। कोई पासवर्ड याद नहीं रखना।
> • ऐप हिंदी या अंग्रेज़ी में इस्तेमाल करें।
> • प्रोफ़ाइल से कभी भी अपना अकाउंट हटाएँ।
>
> **क्लिनिक तक पहुँचें**
> • पता, खुलने का समय और रास्ता।
> • एक टैप में क्लिनिक को कॉल या WhatsApp करें।
>
> यह ऐप अपॉइंटमेंट बुक करने और संभालने के लिए है। यह चिकित्सा सलाह नहीं देता; वह आपके डॉक्टर परामर्श में देते हैं।

### KeshDerma Admin (staff app)

Name "KeshDerma Admin", subtitle "For KeshDerma clinic staff", category **Medical** (or Business), same privacy URL.

> The staff app for KeshDerma Clinic. Sign in with the account the clinic gave you to run the day from your phone:
> • Today's appointments, with arrived, completed and no-show in one tap.
> • Walk-in bookings, rescheduling and cancellations.
> • Patients, call-back requests and feedback.
> • Payments taken at the desk, payment links and receipts.
> • Alerts for new bookings, payments and call-back requests.
>
> This app is only for KeshDerma's staff. It needs an account created by the clinic.

## 8. Screenshots and graphics

- **Ready in the repo:**
  - `mobile/apps/<app>/store/play-icon.png`: Play's 512 px icon.
  - `mobile/apps/<app>/store/feature-graphic.png`: Play's 1024 × 500 banner.
  - To remake them and the app icons after a logo change, run `node scripts/brand-assets.mjs`, then `node scripts/app-icons.mjs`.
- **App Store:** 6.9-inch iPhone screenshots, 1320 × 2868 portrait, 3 to 10 per language. App Store Connect scales them down for smaller iPhones. No iPad screenshots are needed, because both apps are iPhone-only.
- **Google Play:** 2 to 8 phone screenshots, taken on an Android phone. The long side can be at most twice the short side, so iPhone screenshots are too tall.
- **Patient app, in English and in Hindi:**
  1. Home;
  2. choosing a time;
  3. how to pay;
  4. My appointments;
  5. an appointment's page.
- **Admin app:**
  1. Today;
  2. an appointment with its actions;
  3. a walk-in;
  4. payment totals;
  5. alerts in Settings.

  Take them on staging; never show real patients.

## 9. Privacy answers

Neither app has analytics, ads, crash reporting or tracking. Card details are typed into Razorpay's page in the browser, never into the app.

### Apple App Privacy (App Store Connect → App Privacy)

| Data type | Patient app | Admin app | Linked to the person | Used for |
|---|---|---|---|---|
| Contact info: Name, Email address, Phone number | Yes | Yes (staff, and patients staff look up) | Yes | App functionality |
| Health and fitness: Health (the concern typed when booking) | Yes | Yes | Yes | App functionality |
| Purchases: Purchase history | Yes | Yes | Yes | App functionality |
| Identifiers: Device ID (an app-made install id, and the push token) | Yes | Yes | Yes | App functionality |
| Everything else (location, contacts, usage data, diagnostics, etc.) | No | No | | |

**Tracking:** No.

### Google Play: Data safety

**Data collected:**
- **Personal info:** name (required), email (optional) and phone number (required).
- **Health and fitness:** health info (optional; the concern typed when booking).
- **Financial info:** purchase history.
- **Device or other IDs.**

**What to tick for all of it:**
- collected, not shared;
- used for app functionality and account management;
- processed ephemerally: no.

**The rest of the form:**
- **Encrypted in transit:** yes.
- **Users can ask for deletion:** yes, in the app and at `/en/account/delete`.
- Service providers such as Expo, MSG91 and Razorpay don't count as sharing.

### Other Play Console forms

- **Health apps declaration:** pick the healthcare services and management option (appointment booking with a clinic). The app is not a medical device and doesn't diagnose or treat.
- **Content rating (IARC):** category "Utility, productivity, communication or other". Answer no to violence, sexual content, gambling, user-to-user content and location sharing. It offers no digital purchases; payments are for consultations.
- **Target audience:** 18 and over.
- **Ads:** none.
- **App access:** give the review number and code (patient app), or the staging steps and login (admin app). Use the notes below.

### Apple age rating

Answer "None" to everything except **Medical or treatment information: Infrequent/mild**. The app describes hair and skin treatments.

## 10. App Review notes (paste into App Store Connect → App Review Information, and Play's "App access")

**KeshDerma Clinic:**

> KeshDerma Clinic is the booking app of KeshDerma, an Ayurvedic hair and skin clinic in India. Patients book and manage consultations that take place at the clinic or by video call with the clinic's doctor.
>
> To sign in: tap "Book an appointment" (or Profile → Sign in), enter the mobile number XXXXXXXXXX and the code XXXXXX. This review number receives no SMS. Bookings made with it are not sent to the clinic and are cancelled automatically after an hour, so please feel free to book.
>
> To finish a booking without paying, choose "Pay at the clinic". Online payment opens the clinic's Razorpay payment page; it takes real payments, so please don't pay. Payments are for consultations given in person or by video by the clinic's doctor, which are services used outside the app (guidelines 3.1.3(d) and 3.1.3(e)).
>
> Account deletion: Profile → Delete my account.

**KeshDerma Admin** (also send Apple's "Request unlisted app distribution" form for this app):

> KeshDerma Admin is the internal staff app of KeshDerma Clinic. It will be distributed as an unlisted app to the clinic's own staff.
>
> Please review it on our staging server, which has demo data only. On the sign-in screen, tap the version line at the bottom 7 times, then tap "Use the staging server". Then sign in with:
> Email: review@…
> Password: …
>
> The account has the front-desk role: today's appointments, walk-ins, patients, payments, call-back requests and feedback. To protect patient details, the app locks after 3 minutes in the background; unlock it with Face ID or the device passcode, or sign out and in again. Accounts are created by the clinic; there is no sign-up.

## 11. Submitting

### First time

- **iOS, both apps:**
  1. `npx eas-cli build --profile production --platform ios`, then `npx eas-cli submit --platform ios --latest`.
     - The first submit creates the app in App Store Connect (or picks the existing one) and saves an App Store Connect API key on EAS.
     - Then add `"ios": { "ascAppId": "<the app's Apple ID>" }` to the `production` submit profile in `eas.json`. With it, the GitHub workflow can submit without questions.
  2. Fill in the listing, privacy, age rating and review notes, and submit for review in App Store Connect.
  3. **Admin app only:** send Apple's unlisted distribution request. Once Apple approves it, share the unlisted link with staff.
- **Android, both apps:**
  1. `npx eas-cli build --profile production --platform android` gives an `.aab` file.
  2. **Upload the very first one by hand** in Play Console (Testing → Internal testing → Create release). Google's API can't create an app's first release.
  3. In Play Console, create a service account with release permissions and download its JSON key. Add it with `npx eas-cli credentials` → Android → Google Service Account (for submissions).
  4. Fill in the store listing and the forms in section 9.
  5. **Admin app:** stays on **Internal testing**. Add the staff's Google accounts as testers; they install from the opt-in link.
  6. **Patient app:** test on Internal testing, then promote the release to Production in Play Console and send it for review.
- **Both stores:** the first submissions are drafts, so finish each release by hand in the console.

### Every release after that

- **JavaScript-only changes** (screens, text, logic): publish an over-the-air update.
  - Use Actions → Mobile release → "over-the-air update to store builds", or `npx eas-cli update --channel production`.
  - Phones pick it up on their next launch. No store review is needed.
  - Updates only reach builds with the same native layer: `runtimeVersion` is the "fingerprint" of the native code.
- **Native changes** (an Expo SDK upgrade, a new native library, a permission, an icon, the app name) need a new store build.
  - Bump `version` in `app.config.ts`, then run Actions → Mobile release → "build for the stores and submit". Build numbers go up on their own.
  - The upload goes to Play's internal track as a draft; promote it in the console.
- **Forcing old versions to update:** set `APP_MIN_VERSION_PATIENT` or `APP_MIN_VERSION_ADMIN` on the server. Older apps then show "please update".
  - Do this after the new version is live in both stores.
  - Use it when an API change breaks old apps; v1 API changes should be additions only.
- **After an Expo SDK upgrade:** run `npx expo-doctor` in each app, and re-check the iOS privacy manifest in `app.config.ts` against the libraries' own `PrivacyInfo.xcprivacy` files.

## 12. Before each submission

- [ ] `pnpm -r typecheck && pnpm -r lint && pnpm -r test` in `mobile/`, and `npx expo-doctor` in both apps.
- [ ] A preview build was tested on an iPhone and an Android phone, in English and Hindi.
- [ ] Staging demo data was refreshed (`pnpm demo-data --staging`) and the reviewer login works there.
- [ ] `APP_REVIEW_PHONE` and `APP_REVIEW_OTP` are set on live, and the number signs in.
- [ ] The privacy policy and account-deletion page are live and reviewed by the clinic.
- [ ] Review notes, privacy answers and screenshots are up to date for what changed.

## 13. APK without the stores (admin app)

Staff can install the admin app from an APK file instead of Google Play. iPhones can't install APKs; iOS needs Apple's TestFlight or the App Store.

**Building:**
- `.github/workflows/android-apk.yml` builds a signed APK on GitHub's servers. It runs on every push to the `apk` branch that touches the apps, or by hand: Actions → Android APK → Run workflow → branch `apk`. It takes 20–30 minutes.
- The APK is under the run's **Artifacts**, named `keshderma-admin-<version>-<build number>.apk`. GitHub keeps it for 90 days. Downloading it needs a GitHub login, so download it yourself and share the file with staff (Google Drive, email or WhatsApp).

**Installing on a phone:**
1. Open the file.
2. Android asks to allow installing apps from that source (Files, Chrome, WhatsApp): allow it.
3. Play Protect may warn about an unknown developer: choose to install anyway.

**Updating:**
- Install the newer APK over the old one. Staff stay signed in.
- This only works when the new APK has a higher build number (the workflow uses the run number) and is **signed with the same key**.

**The signing key:**
- It is in `~/env-files/keshderma-admin-android.p12` on the developer's Mac. Its alias and password are in `keshderma-admin-android.txt` next to it.
- The repo secrets `ANDROID_ADMIN_KEYSTORE` (the file, base64) and `ANDROID_ADMIN_KEYSTORE_PASSWORD` hold copies for the workflow.
- **Back both files up somewhere safe.** If the key is lost, phones can't update: every staff member has to uninstall the app and install one signed with a new key.
- If the admin app later goes on Google Play under the same package name, give Play this same key as the app signing key. Phones that installed the APK can then update from Play. For EAS builds, upload it with `npx eas-cli credentials`.

**What the APK build doesn't have yet:**
- **The live site must have the app's API (`/api/v1`).** Until this work is deployed, sign-in fails.
- **Push alerts** need the Expo project and Firebase (section 3). Until then, Settings says alerts aren't set up.
- **Over-the-air updates** need the Expo project too, so every change needs a new APK for now.
- **Google's developer verification:** Google has announced that, country by country from late 2026, certified Android phones will only install apps from verified developers, even outside Play. Check when it applies in India before relying on APKs for long. Registering the clinic in Google's Android developer console would cover it.
