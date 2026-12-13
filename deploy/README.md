# Deployment

The site runs at **https://www.keshderma.com** (`keshderma.com` and `keshderma.in` redirect to it)
on the same Plesk server as rnch.org, set up the same way: the server builds each release, the data
is in a MySQL database that Plesk manages (plus uploaded files on disk), and PM2 runs the site behind
Plesk's nginx. On the server it is still set up
under its first domain, `keshderma.scriptertech.net`, so the folder, the Plesk screens and the
`DOMAIN` variable below keep that name. That old address no longer has its own certificate, so don't
use it as the site's address. `keshderma.scriptertech.net` is an additional domain in rnch.org's subscription
(`rnch.scriptertech.net`), so the app runs as rnch.org's user, under the same PM2, and deploys with
the same SSH key. It listens on port **3400** (rnch.org uses 3300).

The deploy folder is:

```
/var/www/vhosts/rnch.scriptertech.net/keshderma.scriptertech.net/keshdermanext
```

Pushing to `main` deploys to **live**, and pushing to `dev` deploys to **staging** (once a
`staging` environment is set up). To deploy by hand, go to Actions → Deploy → Run workflow and
pick a branch and an environment.

The workflow ([.github/workflows/deploy.yml](../.github/workflows/deploy.yml)):

1. Runs lint, the type check, and the unit and database tests ([ci.yml](../.github/workflows/ci.yml)).
   If any fail, it stops there and nothing reaches the server. Pull requests run the same check.
2. Logs in to the server and checks the domain's folder exists, so a wrong key or domain fails early.
3. Packs the commit's source with that environment's `.env.production`.
4. Uploads it over SSH, as the subscription's own user (never root), to
   `keshdermanext/releases/<timestamp>-<commit>`.
5. On the server: `pnpm install`, dumps the database (`backups/`), then `pnpm build`, which applies migrations
   and prerenders the public pages from the live database. The site keeps serving the previous
   release throughout. A failed install or build is discarded, but its migrations may already have
   run (see Rolling back).
6. Points `current` at the new release and restarts it under PM2.
7. Checks that the new build is answering. If it isn't within 60 seconds, the workflow switches
   back to the previous release and the run fails.

**Why the build runs on the server.** Public pages read the database through `"use cache"` and are
prerendered during `next build`. A build on GitHub can't reach the server's MySQL (it only listens
locally) and would prerender an empty database. Building on the server also runs migrations against
the real database.

All secrets and settings live on GitHub. The server only gets:

- the commit's source, never a git checkout
- its `.env.production` file (mode 600), because the app needs those values when it builds and runs

The server never holds git credentials, a GitHub token or the SSH private key.

```
keshdermanext/
├── current -> releases/20261114120000-abc1234
├── releases/
│   ├── 20261114120000-abc1234/   source, node_modules/, .next/, .env.production, REVISION
│   └── …                          the newest KEEP_RELEASES are kept
├── data/                         uploaded files, shared by every release:
│   ├── uploads/                  public images, served at /uploads/…
│   └── private/                  consent forms, before/after originals, invoice PDFs
├── backups/                      keshderma-<release>.sql.gz, a dump taken before each deploy's migrations (last 10)
├── nightly-backups/              keshderma-<date>.tar.gz: database dump + files, nightly (last 14)
├── ecosystem.config.js           rewritten by every deploy
└── .environment                  which environment owns this folder
```

The database itself (patients, appointments, payments, content, staff) is the MySQL database
`keshderma` in Plesk: see [The database](#the-database). `data/`, `backups/` and `nightly-backups/`
hold patient records too. Keep them out of anything shared, and set up the nightly backup below.

## Server setup

### The user, PM2 and the deploy key

These come from rnch.org's server setup (its `deploy/README.md`, steps 1–4) and need nothing new:
SSH access with `/bin/bash`, PM2 installed in `~/.npm-global` with Plesk's Node.js 22,
`pm2 startup`, and the deploy key in `~/.ssh/authorized_keys`. Both apps run under that user's PM2,
so `pm2 ls` lists `rnchnext` and `keshdermanext`. Each deploy restarts only its own app, and
`pm2-logrotate`, if rnch.org's setup installed it, covers both. pnpm comes from Node's built-in
corepack, so nothing else needs installing.

The server builds the app, so it needs about 2 GB of free memory during a deploy and access to the
npm registry. Backups need `mysqldump`, which comes with Plesk's MariaDB server (`/usr/bin/mysqldump`).
Until the move from SQLite is finished, the build still installs `better-sqlite3` (a development
dependency, used only to import the old database): it downloads a prebuilt binary for Linux x64, or
compiles one, which needs `python3`, `make` and `g++`.

If KeshDerma moves to its own subscription later, do the same for that subscription's user and
unset `SUBSCRIPTION_DOMAIN`:

1. In Plesk, set the subscription's SSH access to `/bin/bash`, not the chrooted shell.
2. Install PM2 for that user:
   ```bash
   export PATH=/opt/plesk/node/22/bin:$PATH
   npm config set prefix ~/.npm-global
   npm install -g pm2
   echo 'export PATH=$HOME/.npm-global/bin:/opt/plesk/node/22/bin:$PATH' >> ~/.bashrc
   ```
3. Run `pm2 startup`; it prints a `sudo …` command that root runs once.
4. As root, run [setup-deploy-key.sh](setup-deploy-key.sh) with the user and its home
   (`bash setup-deploy-key.sh <user> /var/www/vhosts/<domain>`). It prints the private half for
   `SSH_PRIVATE_KEY`.

### The domain

In Plesk, under **Websites & Domains → keshderma.scriptertech.net**:

1. **Document root** (Hosting Settings). Plesk's default for an additional domain is the domain's
   folder itself, which would put `keshdermanext`, and with it the database, inside the web root.
   Set it to `keshderma.scriptertech.net/httpdocs` so the app folder sits next to the web root, the
   way rnch.org's `rnchnext` does.
2. **nginx** (Hosting & DNS → Apache & nginx Settings): untick **Proxy mode** and add this under
   **Additional nginx directives**:
   ```nginx
   # Admin uploads accept images and consent files up to 10 MB.
   client_max_body_size 12m;

   location ~ / {
       proxy_pass http://127.0.0.1:3400;
       proxy_http_version 1.1;
       # Server Actions compare the Origin header with the forwarded host.
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-Host $host;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Real-IP $remote_addr;
       # Pages stream their dynamic parts; buffering would hold them back.
       proxy_buffering off;
   }
   ```
   Until the first deploy, this shows `502 Bad Gateway`: nothing listens on 3400 yet.
3. **HTTPS:** a Let's Encrypt certificate under **SSL/TLS Certificates** and the permanent 301
   redirect from HTTP in **Hosting Settings**. The sign-in cookie is HTTPS-only in production and the
   site sends HSTS, so it must stay on HTTPS.

### The database

The data lives in a MariaDB database created in Plesk, so it shows up under **Databases** and can
be browsed with phpMyAdmin.

1. **Check the server.** The live server runs **MariaDB 10.11** (Ubuntu 24.04's), which is what CI
   tests against. In phpMyAdmin's SQL tab, `select version(), @@binlog_format` must show 10.11 and
   `MIXED` or `ROW` (the app uses READ COMMITTED, which can't use statement-based logging). CI
   tests MariaDB 10.11 only; treat any other server or version as untested.
2. **Create it.** **Websites & Domains → rnch.scriptertech.net → Databases → Add Database**:
   - Database name: `keshderma` (Plesk may prefix it, e.g. `rnch_keshderma`; use the name it shows)
   - Database server: the local MariaDB
   - Create a database user, e.g. `keshderma`, with a generated password (about 24 characters).
     Plesk grants it everything on this database, which the migrations need.
3. **Tell the app.** Add one line to the environment's `APP_ENV_FILE` secret (percent-encode any
   `@ : / ? # %` in the password, or generate one without them):
   ```bash
   DATABASE_URL=mysql://keshderma:<password>@localhost:3306/keshderma
   ```
   The deploy refuses to run without it. The first build creates the tables.

**Browsing the data.** In Plesk, **Databases → keshderma → phpMyAdmin** opens it in the browser
(signed in as the database user). Treat it as read-only: change data through the admin screens,
which keep the audit log, the invoice numbering and the booking rules intact. If you must edit a
row by hand, take a backup first (`nightly-backup.sh`, below). For a desktop tool such as
TablePlus or MySQL Workbench, connect over an SSH tunnel as the subscription user to
`127.0.0.1:3306`; don't open MySQL's port to the internet.

## GitHub setup

**Once per repository:** set `PROJECT_NAME` as a repository variable (not on an environment) to
the bare project name. The deploy adds `next`, so `keshderma` gives the folder `keshdermanext`.

**Once per environment:** create `live` (and `staging` if you want one) under Settings →
Environments. Set **Deployment branches** to `main` only for live and `dev` only for staging. For
live, add **Required reviewers** too if you want a manual approval before each deploy.

| Name | Kind | Value |
| --- | --- | --- |
| `APP_ENV_FILE` | secret | The whole runtime `.env`, in the format of `.env.example`, with this environment's real URL and keys. It must set `DATABASE_URL` (see [The database](#the-database)), `NEXT_PUBLIC_SITE_URL` and a `SESSION_SECRET`, `APP_TOKEN_SECRET` and `CRON_SECRET` of at least 32 characters each, and must not set `DATA_DIR`. |
| `SSH_PRIVATE_KEY` | secret | The private deploy key: the same one as rnch.org's `SSH_PRIVATE_KEY` |
| `SSH_KNOWN_HOSTS` | secret | The server's host key lines, so the runner can verify the server |
| `PROJECT_NAME` | repository variable | `keshderma`. Set it once on the repo, not per environment. |
| `DOMAIN` | variable | The Plesk domain the app's folder sits under: `keshderma.scriptertech.net`. This is not the public address (`www.keshderma.com`); that comes from `NEXT_PUBLIC_SITE_URL` in `APP_ENV_FILE`. |
| `SUBSCRIPTION_DOMAIN` | variable | The Plesk subscription the domain belongs to: `rnch.scriptertech.net`. The app then goes in `/var/www/vhosts/<SUBSCRIPTION_DOMAIN>/<DOMAIN>/<PROJECT_NAME>next`. Leave it unset for a domain with its own subscription, which uses `/var/www/vhosts/<DOMAIN>/<PROJECT_NAME>next`. |
| `SSH_HOST` | variable | The server's IP, the same as rnch.org's |
| `SSH_USER` | variable | rnch.org's subscription user. `root` is refused. |
| `APP_PORT` | variable | `3400`, the port PM2's process listens on and nginx proxies to. Every Node app on the server needs its own: rnch.org uses 3300, so give staging another one too. |
| `PM2_APP_NAME` | variable | `keshdermanext`. Defaults to `<PROJECT_NAME>next-<environment>`. |
| `SSH_PORT` | variable | Optional, defaults to `22` |
| `KEEP_RELEASES` | variable | Optional, defaults to `3`. Each release holds its own `node_modules`. |

`SESSION_SECRET` signs staff sessions, so changing it signs everyone out. `APP_TOKEN_SECRET` signs
invoice download links sent to patients, so changing it breaks links already sent. Set both once
and keep them.

The same setup from a terminal with the GitHub CLI:

```bash
R=beniwal/KeshDerma ENV=live
gh variable set PROJECT_NAME -R $R --body keshderma

gh api -X PUT repos/$R/environments/$ENV \
  -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST repos/$R/environments/$ENV/deployment-branch-policies -f name=main -f type=branch

gh variable set DOMAIN              -R $R --env $ENV --body keshderma.scriptertech.net
gh variable set SUBSCRIPTION_DOMAIN -R $R --env $ENV --body rnch.scriptertech.net
gh variable set APP_PORT            -R $R --env $ENV --body 3400
gh variable set PM2_APP_NAME        -R $R --env $ENV --body keshdermanext
gh variable set SSH_HOST            -R $R --env $ENV --body <server>
gh variable set SSH_USER            -R $R --env $ENV --body <rnch.org's subscription user>

# Check the fingerprints against `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the server.
ssh-keyscan <server> | gh secret set SSH_KNOWN_HOSTS -R $R --env $ENV
gh secret set SSH_PRIVATE_KEY -R $R --env $ENV < <rnch.org's deploy key file>

# Keep this file outside the repo: `next build` would also read a .env.production.local in the project.
gh secret set APP_ENV_FILE -R $R --env $ENV < ~/env-files/keshderma-live.env
```

Before anything else, the deploy logs in to the server with these settings and checks that the
domain's folder exists. Each folder records which environment owns it; a deploy into a folder another
environment owns is refused, so a wrong `DOMAIN` can't send `dev` code to live.

A changed setting takes effect on the next deploy. Values starting with `NEXT_PUBLIC_` are compiled
into the build, and the rest are read when the server starts. To apply a change without new code,
run the workflow by hand.

## First deploy

The first deploy creates the tables in the MySQL database and loads the starter content from
`src/lib/db/seed/starter.json`: placeholder clinic facts, the doctor, services and hours, condition
and treatment pages, blog articles and **sample** testimonials (marked "Sample content"). The admin
dashboard lists everything placeholder under "Needs attention".

It has **no staff login**. Create the owner in either of two ways.

**Through the deploy (no SSH needed).** Add these lines to the environment's `APP_ENV_FILE` secret,
then run the Deploy workflow:

```bash
ADMIN_EMAIL=owner@clinic.in
ADMIN_PASSWORD='a-strong-password'
ADMIN_NAME="Owner's name"
```

The build creates that owner only while there is no owner at all, so it can't overwrite anyone
later. Remove the lines from the secret once you can sign in. Leave out `ADMIN_PASSWORD` and the
account gets a random password: then use **Forgot password** on `/admin/login`, which needs email
(below).

**Over SSH**, as the subscription user (Plesk also has an **SSH Terminal** under the domain):

```bash
APP=/var/www/vhosts/rnch.scriptertech.net/keshderma.scriptertech.net/keshdermanext
export PATH=/opt/plesk/node/22/bin:$PATH
cd $APP/current && node_modules/.bin/tsx scripts/create-admin.ts owner@clinic.in 'a-strong-password' "Owner's name"
```

At the first sign-in the owner sets up two-factor with an authenticator app, then invites the rest of
the staff from **Admin → Settings → Staff**. Each invitation is emailed, and the owner also sees the
link to share another way. It works for 72 hours.

Then:

1. Point the Razorpay and WhatsApp webhooks at `https://<DOMAIN>/api/razorpay/webhook` and
   `https://<DOMAIN>/api/whatsapp/webhook`.
2. Create a free [UptimeRobot](https://uptimerobot.com) monitor for `https://<DOMAIN>/en` that
   alerts your email or WhatsApp.

## Scheduled jobs

The app runs its own jobs while it is up ([src/lib/scheduler.ts](../src/lib/scheduler.ts)): releasing
unpaid booking holds every minute, appointment reminders every 10 minutes, scheduled blog posts every
15 minutes and Google reviews every 6 hours. They need `CRON_SECRET`; nothing needs setting up in
Plesk.

## Email (SMTP)

With SMTP set up, the site sends booking confirmations, receipts and invoices, reminders, staff
invitations and password resets. Without it, emails are logged as "skipped" in **Admin → Messages
log**, and invitation links still show to the owner.

Set it up in **Admin → Settings → Email** (owner only): server, port, username, app password, From
address and the reception email for staff alerts. **Send test email** tries the form's values and
emails you. The password is stored encrypted with a key derived from `APP_TOKEN_SECRET`; if that
secret changes, enter the password again.

Until something is saved there, the site falls back to these variables in `APP_ENV_FILE`:

```bash
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587               # 587 = STARTTLS, 465 = TLS
SMTP_USER=clinic@gmail.com
SMTP_PASSWORD='app-password'
MAIL_FROM=clinic@gmail.com  # a bare address is sent as "KeshDerma Clinic <address>"
```

- **Gmail / Google Workspace:** `smtp.gmail.com`, your address as the username, and an app password.
  Turn on 2-Step Verification first, then create one at myaccount.google.com/apppasswords.
- **Plesk mailbox:** create e.g. `no-reply@<DOMAIN>` under **Mail**, use the server's mail hostname as
  the server, and turn on DKIM and check SPF, otherwise mail may land in spam.

## Data and backups

The site stores its records in the MySQL database and its files in `data/`. Deploys never touch
either except to apply migrations.

- **Before every deploy** the database is dumped to `backups/keshderma-<release>.sql.gz`
  (`mysqldump --single-transaction`, a consistent snapshot while the site keeps writing). The last
  10 are kept. Files are not copied.
- **Every night** (once set up below) a dump of the database, `uploads/` and `private/` go into one
  archive in `nightly-backups/`, and Plesk's Backup Manager copies that folder off the server.
  Plesk's Backup Manager also backs up the database itself when the subscription is backed up.

Keep the app to the single PM2 process the deploy starts: don't scale it to cluster mode (the
scheduled jobs rely on one process; the booking and payment rules themselves are safe with more,
because they lock rows in MySQL).

### Nightly backups (set up once)

[deploy/nightly-backup.sh](nightly-backup.sh) writes `nightly-backups/keshderma-YYYYMMDD-HHMM.tar.gz`
(UTC time) with a consistent dump of the database (`keshderma.sql`) and both file folders, keeps
the newest 14, and exits with an error if anything fails. It reads `DATABASE_URL` from the current
release's `.env.production`.

1. **Schedule it.** In Plesk: **Websites & Domains → rnch.scriptertech.net → Scheduled Tasks → Add
   Task** (the subscription's tasks run as its user).
   - Task type: **Run a command**
   - Command:
     ```
     bash /var/www/vhosts/rnch.scriptertech.net/keshderma.scriptertech.net/keshdermanext/current/deploy/nightly-backup.sh /var/www/vhosts/rnch.scriptertech.net/keshderma.scriptertech.net/keshdermanext
     ```
   - Run: **Daily** at 02:45
   - Notify: **Errors only**, to your email

   Click **Run Now** once to check it. It should print `✓ …/nightly-backups/keshderma-….tar.gz`.
2. **Copy it off the server.** rnch.org's Backup Manager schedule backs up the subscription's files,
   which include this folder. Add these to its **Exclude files**:
   `keshderma.scriptertech.net/keshdermanext/releases/*/node_modules` and
   `keshderma.scriptertech.net/keshdermanext/releases/*/.next`.

**Restoring from an archive:**

```bash
cd /var/www/vhosts/rnch.scriptertech.net/keshderma.scriptertech.net/keshdermanext
pm2 stop keshdermanext
mkdir restore && tar -xzf nightly-backups/keshderma-<stamp>.tar.gz -C restore
mysql -u keshderma -p keshderma < restore/keshderma.sql      # asks for the database password
rsync -a restore/uploads/ data/uploads/ && rsync -a restore/private/ data/private/   # only if files are missing
rm -rf restore
pm2 start keshdermanext
```

## Rolling back

- **Automatic:** a release that doesn't start serving is replaced by the previous one, and the run
  fails with the last 50 lines of the PM2 log.
- **Re-deploy an older commit:** open an earlier successful Deploy run in Actions and choose
  **Re-run all jobs**. This rebuilds that commit with the current settings.
- **On the server:** point `current` at a previous release and restart:
  ```bash
  cd /var/www/vhosts/rnch.scriptertech.net/keshderma.scriptertech.net/keshdermanext
  ln -sfn releases/<id> current && pm2 restart keshdermanext
  ```

Migrations only move forward, and they run before the build, so even a deploy that failed may have
applied them. If the live release can't read the migrated database, restore the copy taken just
before the bad release, the backup named after it (the run's warning names it). Anything written
since then is lost.

```bash
cd /var/www/vhosts/rnch.scriptertech.net/keshderma.scriptertech.net/keshdermanext
pm2 stop keshdermanext
gunzip -c backups/keshderma-<bad-release>.sql.gz | mysql -u keshderma -p keshderma   # asks for the database password
pm2 start keshdermanext
```

The site is down for a second or two during each restart.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| The Check job fails | Lint, type or test errors. Its log shows them, and nothing was sent to the server. Run `pnpm lint`, `pnpm typecheck` and `pnpm test` locally. |
| `… is not set for live` | A secret or variable from GitHub setup is missing on that environment |
| `The server refused SSH_PRIVATE_KEY` | `SSH_PRIVATE_KEY` or `SSH_USER` isn't the pair rnch.org deploys with |
| `The server's host key doesn't match SSH_KNOWN_HOSTS` | Redo `SSH_KNOWN_HOSTS` |
| `… does not exist on the server` | `DOMAIN` or `SUBSCRIPTION_DOMAIN` doesn't match the folders under `/var/www/vhosts` |
| `node is not installed on the server` / `pm2 is not installed` | rnch.org's server setup, or the subscription's shell is chrooted |
| Build `Killed` or exit code 137 | The server ran out of memory during `next build`. Add swap or RAM. |
| `better-sqlite3` fails to install | Only until the move from SQLite is finished. No prebuilt binary could be downloaded. Install `python3`, `make` and `g++`, or check the server can reach github.com. |
| `DATABASE_URL is not set` / `Access denied for user` | `APP_ENV_FILE` lacks `DATABASE_URL`, or its user, password or database name doesn't match Plesk → Databases |
| `mysqldump failed` / `mysqldump is not installed` | The backup before migrations failed, so the deploy stopped before changing anything. Check `mysqldump --version` as the subscription user and the `DATABASE_URL` credentials. |
| `The MySQL database is empty but …/keshderma.db exists` | The cutover from SQLite hasn't been done: see [MYSQL-CUTOVER.md](MYSQL-CUTOVER.md) |
| `did not start serving` | It was rolled back automatically. The PM2 log is in the run. A port another app already uses (rnch.org: 3300) is a common cause. |
| `502 Bad Gateway` | PM2 isn't running the app, or nginx proxies to a different port than `APP_PORT`. Check `pm2 ls` as the subscription user. |
| Plesk's "Domain Default page" | The nginx directives aren't saved for the domain, or **Proxy mode** is still on |
| `413 Request Entity Too Large` on upload | `client_max_body_size` is missing (The domain, step 2) |
| `Invalid Server Actions request` | nginx isn't forwarding `Host` (The domain, step 2) |
| Sign-in doesn't stick | The site is being served over HTTP. Turn on HTTPS and the redirect (The domain, step 3). |
| Owner sign-in says the email and password don't match | The live database has no owner yet, or a different one. See First deploy. |
| Emails show as "skipped" or "failed" in Admin → Messages log | SMTP isn't set, or its password is wrong. With Gmail, use an app password. |
| Logs | `pm2 logs keshdermanext --lines 100`, as the subscription user |
