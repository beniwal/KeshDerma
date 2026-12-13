# Cutover: SQLite → MariaDB (one time)

The live site still runs on the SQLite file `data/keshderma.db` until the first deploy of the
MariaDB code. This is the checklist for that day. It takes about 15 minutes with the site stopped;
the data copy itself takes under a second at today's size. ("MySQL" below means the server's
MariaDB 10.11: same tools, same `mysql://` URL.)

**13 Dec 2026, first attempt:** the deploy stopped at its pre-deploy backup because the server runs
MariaDB 10.11, not MySQL 8, and nothing was changed. The code now targets MariaDB 10.11 (CI and the
rehearsal below run on it). Every server command needs `sudo -u rnchscriptertech` in front when
the SSH Terminal isn't already that user, e.g. `sudo -u rnchscriptertech pm2 stop keshdermanext`.

```
APP=/var/www/vhosts/rnch.scriptertech.net/keshderma.scriptertech.net/keshdermanext
```

## Before the day

1. **The database exists** in Plesk and `APP_ENV_FILE` (the `live` environment secret) has
   `DATABASE_URL` pointing at it: [README.md → The database](README.md#the-database). The release
   running now ignores that line, so it is safe to add early.
2. **Rehearsed locally:** the latest live backup imports cleanly
   (`pnpm db:import-sqlite path/to/keshderma.db` into an empty local database), `pnpm build`
   succeeds against it, and `pnpm test` and `pnpm test:e2e` pass on the `mysql` branch.
   - Done on 12 Dec 2026 with that day's backup:
     - 444 rows in 31 tables imported in 0.2 s, with every count and checksum matching.
     - `main` (SQLite) and `mysql` were run side by side on that data and compared:
       - every public and staff `/api/v1` response
       - every appointment, patient, payment and enquiry detail
       - all 136 public pages (text, meta tags, structured data)
     - Everything matched once per-login values (tokens, session ids, request ids) were left out.
       The sitemap lists the same URLs in a different order, which search engines ignore.
   - For the browser tests, blank the integration keys and set
     `NEXT_PUBLIC_SITE_URL=http://localhost:3100`, as on a fresh checkout. They assume mock
     Razorpay, no captcha and owner two-factor on.
3. Pick a quiet time (late evening IST). Razorpay and WhatsApp retry webhooks for hours, so nothing
   they send while the site is stopped is lost.

## On the day

1. **Add `IMPORT_SQLITE=1`** to `APP_ENV_FILE`. It tells the build to copy the SQLite database into
   the empty MySQL database instead of seeding starter content.
2. **Stop the site** (SSH Terminal, as the subscription user):
   ```bash
   sudo -u rnchscriptertech pm2 stop keshdermanext
   ```
3. **Full backup** now that nothing is writing, and download it to your computer:
   ```bash
   sudo -u rnchscriptertech bash $APP/current/deploy/nightly-backup.sh $APP
   ls -lh $APP/nightly-backups | tail -1
   ```
4. **Merge** the `mysql` branch into `main` (pull request → merge). The Deploy workflow then:
   - runs the checks against a MySQL service;
   - on the server: installs, dumps the (still empty) MySQL database and copies the SQLite file to
     `backups/`, then `pnpm build`, which creates the tables, **imports every row from
     `data/keshderma.db`, compares row counts and checksums table by table, and aborts on any
     difference** (nothing is committed then), then prerenders the site from MySQL;
   - starts the new release and checks it answers.

   The build log lists each table with its row count. Compare them with the counts of the backup
   from step 3.
5. **Check the site** (a few minutes):
   - the home page and a treatment page load;
   - admin sign-in works; Today, Appointments, Payments and Invoices show the existing records;
   - start a booking up to the payment step, then cancel it;
   - Plesk → Databases → keshderma → phpMyAdmin shows the tables with data.
6. **Afterwards:**
   - remove `IMPORT_SQLITE=1` from `APP_ENV_FILE`;
   - rename the old file so nothing can import it again:
     `mv $APP/data/keshderma.db $APP/data/keshderma.pre-mysql.db` (keep it for 30 days, then delete it);
   - set up the nightly backup task if it isn't already (README.md → Nightly backups); it now dumps MySQL;
   - a follow-up commit removes `better-sqlite3`, `src/lib/db/import-sqlite.ts`,
     `scripts/sqlite-to-mysql.ts` and the SQLite backup step in `deploy/remote-deploy.sh`.

## If something goes wrong

- **The deploy fails before the new release starts** (checks, install, import or build): the site
  is still stopped and the SQLite file is untouched. Start the old release again with
  `sudo -u rnchscriptertech pm2 start keshdermanext`, read the run's log, fix, and try another day. If the import got as far
  as MySQL, empty that database (phpMyAdmin → Operations → drop all tables, or recreate it) before
  the next attempt: the import only runs into an empty database.
- **The new release runs but something is wrong** before anyone has booked or paid on it: roll back
  to the previous release (README.md → Rolling back, "On the server"). It uses SQLite, which has
  everything up to step 2.
- **After the new release has taken bookings or payments:** don't go back to SQLite; those would be
  lost. Fix forward, or restore MySQL from `backups/keshderma-<release>.sql.gz`.
