# Chat handover: auto-deploy and the move to SQLite

> **Since December 2026 the database is MySQL 8, not SQLite** (branch `mysql`; see
> [deploy/MYSQL-CUTOVER.md](../deploy/MYSQL-CUTOVER.md) and [ARCHITECTURE.md](ARCHITECTURE.md)). The
> SQLite details below are kept as a record of that time.

Written 14 Nov 2026 at the end of the chat that set up deployment. Read this first if you're
picking the project up in a new chat. For the build itself, see [HANDOVER.md](HANDOVER.md). For the
server and GitHub setup, see [deploy/README.md](../deploy/README.md).

This file holds no secrets. Keep it that way, because the repo is public.

**Mobile apps work (started 15 Nov):** the API is live and the admin app ships as an APK. See [MOBILE-HANDOVER.md](MOBILE-HANDOVER.md), "Pick up here".

## Where things stand

- **Live:** https://keshderma.scriptertech.net, deployed from commit `0db9c58` on `main` (15 Nov 2026: the mobile API, see MOBILE-HANDOVER.md).
- **Deploys:** every push to `main` deploys automatically. The last three runs succeeded.
- **Checked after the last deploy:** `/en`, `/hi`, `/en/blog`, `/en/book`, `/en/doctor`,
  `/admin/login`, `/sitemap.xml` and `/robots.txt` all return 200. The sitemap uses the https domain.
- **Owner two-factor is off** (`ADMIN_REQUIRE_OWNER_MFA=false`) locally and on live, at the owner's
  request. Every deploy prints a warning about it. An account that has already set up an
  authenticator app is still asked for a code.
- **Working tree:** clean apart from this file, which isn't committed.

## What this chat did

1. **Auto-deploy with GitHub Actions**, copied from rnch.org
   (`/Users/admin/Public/Projects/rnch.org`). The site runs on the same Plesk server, as an
   additional domain in rnch.org's subscription. It uses rnch's system user, PM2 and SSH key, and
   listens on port **3400** (rnch uses 3300). The code is at https://github.com/beniwal/KeshDerma.
2. **Moved from Supabase to SQLite**, because Supabase is hard to host on Plesk and the owner
   wanted it "same as rnch". It now uses better-sqlite3 and Drizzle. The table below maps what each
   part of Supabase was replaced with.
3. **The first owner comes from the env file.** On a deploy with no active owner, `ADMIN_EMAIL`,
   `ADMIN_PASSWORD` (10+ characters) and `ADMIN_NAME` create one.
4. **Email over SMTP** (Gmail, with an app password), like rnch. Resend is gone.
5. **Set up the live env file**, uploaded it as a GitHub secret, and deployed.

### Supabase replacements

| Supabase | Now | Where |
|---|---|---|
| Postgres | One SQLite file, `DATA_DIR/keshderma.db` (WAL) | `src/lib/db/connection.ts`, `src/lib/db/index.ts` |
| SQL migrations | Drizzle migrations | `src/lib/db/schema.ts`, `drizzle/` |
| Exclusion constraint (no double booking) | Insert and update triggers | `drizzle/0001_no_overlap.sql` |
| RPC functions | Synchronous transactions | `src/lib/db/procedures.ts` |
| Row-level security | Checks in code: public filters and `doctorScope(user)` | `src/lib/auth/staff.ts` |
| Supabase Auth | bcrypt passwords, a signed `kd_session` cookie, TOTP two-factor, single-use invite and reset links | `src/lib/auth/`, `src/app/admin/auth-actions.ts` |
| Storage buckets | Folders on disk: `uploads/` (public at `/uploads/…`) and `private/` (signed, expiring links at `/api/files/…`) | `src/lib/storage.ts` |
| pg_cron | An in-process scheduler that calls `/api/cron/*` with `CRON_SECRET` | `src/instrumentation.ts`, `src/lib/scheduler.ts` |
| Seed SQL | `starter.json`, loaded on the first setup | `src/lib/db/seed/starter.json`, `scripts/db-setup.ts` |

Timestamps are stored as ISO UTC text. IDs are UUID text. Column names stayed snake_case, so row
shapes match the old Supabase types.

## How the deploy works

On a push to `main`, [deploy.yml](../.github/workflows/deploy.yml) works like this:

1. It runs the checks in [ci.yml](../.github/workflows/ci.yml): lint, type check, and the unit and
   database tests.
2. It checks the settings and logs in to the server.
3. It packs the commit with `.env.production`, taken from the `APP_ENV_FILE` secret.
4. It uploads the package and runs [remote-deploy.sh](../deploy/remote-deploy.sh) on the server.
   That script installs packages, backs up the database, and runs `pnpm build`, which runs the
   migrations and then `next build`. It then switches PM2 to the new release. If the new release
   doesn't answer within 60 seconds, it rolls back.

The build runs on the server because the public pages are prerendered from the live database.

**Server folder:** `/var/www/vhosts/rnch.scriptertech.net/keshderma.scriptertech.net/keshdermanext`.
Its `data/` folder holds the live database and uploads. Never delete it.

**GitHub settings** (repo `beniwal/KeshDerma`):

| Name | Kind | Value |
|---|---|---|
| `PROJECT_NAME` | Repo variable | `keshderma` |
| `DOMAIN` | `live` variable | `keshderma.scriptertech.net` |
| `SUBSCRIPTION_DOMAIN` | `live` variable | `rnch.scriptertech.net` |
| `APP_PORT` | `live` variable | `3400` |
| `PM2_APP_NAME` | `live` variable | `keshdermanext` |
| `SSH_HOST`, `SSH_USER` | `live` variables | Same as rnch.org |
| `APP_ENV_FILE` | `live` secret | The whole live env file |
| `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS` | `live` secrets | rnch.org's deploy key |

## Env files

Neither file is in git. Never commit either one.

- **`.env.local`** is for local development. It points at `http://localhost:3100`, has
  `SESSION_SECRET`, two-factor off, the `ADMIN_*` lines and the Gmail SMTP settings.
- **`~/env-files/keshderma-live.env`** (mode 600) is the live file. It is the master copy of the
  `APP_ENV_FILE` secret.
  - **Filled:** the site URL, `SESSION_SECRET`, `APP_TOKEN_SECRET`, `CRON_SECRET`, two-factor
    (off), `ADMIN_EMAIL`, `ADMIN_PASSWORD` and SMTP.
  - **Still empty:** Razorpay, WhatsApp, Google Places and Calendar, Turnstile and
    `RECEPTION_EMAIL`. Until they're set, those features only write to the log.

To change a live setting, edit the live file, upload it, and deploy again. Changing a secret
doesn't trigger a deploy on its own.

```bash
gh secret set APP_ENV_FILE -R beniwal/KeshDerma --env live < ~/env-files/keshderma-live.env
gh workflow run Deploy -R beniwal/KeshDerma --ref main -f environment=live   # or push a commit
```

The deploy refuses these mistakes in the env file:

- a missing or local `NEXT_PUBLIC_SITE_URL`
- a secret shorter than 32 characters
- a `DATA_DIR` line (the deploy sets it)

## Problems hit in this chat

- **`git push` returns 403.** The macOS keychain holds a different GitHub account. Push through the
  gh login instead:
  `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push`.
- **The server folder was a root-owned git clone,** so the deploy couldn't write to it. The owner
  fixed the permissions. The workflow now checks that the paths it writes to are writable before
  uploading. The leftover root-owned clone files (`.git` and so on) are harmless.
- **pnpm 10 doesn't run `pre`/`post` scripts.** That's why `build` and `dev` call
  `scripts/db-setup.ts` directly.
- **Next 16 refuses a second dev server in the same folder.** For a separate test server, copy the
  project elsewhere, or use `E2E_BASE_URL` (see HANDOVER.md).
- **The owner e2e tests expect two-factor on.** Run them with `ADMIN_REQUIRE_OWNER_MFA=true` in the
  test server's environment.
- **SQLite CHECK constraints can't contain subqueries and have no regex.** The schema uses `GLOB`,
  `LIKE` and `instr` instead.
- **The live database has already applied `0000_init` and `0001_no_overlap`.** Never edit those
  files. For schema changes, edit `schema.ts`, run `pnpm db:generate` and commit the new migration.
  Before each migration, the deploy backs the database up to `backups/`.

## Verification (14 Nov)

- **Type check, lint and build:** clean. The build produced 208 pages with no warnings.
- **Unit and database tests:** 340 passed.
- **End-to-end:** 80 of 84 passed, and 4 are skipped by design.
- **Deploy rehearsal:** `remote-deploy.sh` ran in a Linux container. The first deploy created the
  database and the owner. The second backed up the database and reused the build cache.
- **Live deploy:** it succeeded, and the pages above returned 200.

## Next steps

- [ ] **Sign in** at https://keshderma.scriptertech.net/admin/login. Then delete the `ADMIN_EMAIL`
  and `ADMIN_PASSWORD` lines from `~/env-files/keshderma-live.env` and upload the file again.
- [ ] **Set up the nightly backup** as a Plesk scheduled task, following "Nightly backups" in
  [deploy/README.md](../deploy/README.md). Until then, the only backups are the ones taken before
  each deploy.
- [ ] **Add the integration keys** to the live file when the accounts exist: Razorpay, WhatsApp,
  Google and Turnstile. Also set `RECEPTION_EMAIL`, or the front desk gets no email alerts.
- [ ] **Run the checks that needed a live URL:** Lighthouse on mobile, the Google Rich Results
  Test, and a test send of each WhatsApp and email template.
- [ ] **Optionally delete the leftover clone files** in `keshdermanext` as root. Keep `current`,
  `releases/`, `data/`, `backups/`, `ecosystem.config.js` and `.environment`.
- [ ] **Optionally set up staging:** create a `staging` GitHub environment with its own folder,
  port and env file. Pushes to `dev` then deploy there.
- [ ] **Fix two existing Enquiries bugs** (not fixed yet):
  - **The "All" tab shows only new enquiries.** `'all'` isn't in `STATUSES`, so `?status=all`
    falls back to `'new'`
    ([enquiries/page.tsx:22](../src/app/admin/(protected)/enquiries/page.tsx#L22)).
  - **A name-only search matches every row.** Stripping non-digits leaves an empty phone search,
    and "contains ''" matches everything
    ([enquiries/page.tsx:29](../src/app/admin/(protected)/enquiries/page.tsx#L29)).
- [ ] **Consider turning owner two-factor back on** before real patient data goes in. In the live
  file, set `ADMIN_REQUIRE_OWNER_MFA=true` and deploy.

The owner decisions and launch tasks in [HANDOVER.md](HANDOVER.md#before-launch) still apply.

## Useful commands

```bash
pnpm dev                      # port 3100; creates data/keshderma.db and local logins on first run
pnpm db:reset                 # start again from an empty local database
pnpm typecheck && pnpm lint && pnpm test
pnpm db:generate              # new migration after editing src/lib/db/schema.ts
pnpm create-admin <email> <password> ["Full name"]   # add an owner to the local database
pnpm backup                   # database + files to a tar.gz
gh run list -R beniwal/KeshDerma -L 5     # recent deploys
gh run view <id> -R beniwal/KeshDerma --log-failed
```

The local logins created by `pnpm dev` and `pnpm db:reset` use the password `KeshDerma!2026`. They
exist only in the local database, never on live.
