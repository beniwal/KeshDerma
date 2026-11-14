# Deployment

The site runs at **https://keshderma.scriptertech.net** on the same Plesk server as rnch.org.
`keshderma.scriptertech.net` is an additional domain in rnch.org's subscription
(`rnch.scriptertech.net`), so the app runs as rnch.org's user, under the same PM2, and deploys
with the same SSH key. It listens on port **3400** (rnch.org uses 3300). The data stays in Supabase
cloud.

The deploy folder is:

```
/var/www/vhosts/rnch.scriptertech.net/keshderma.scriptertech.net/keshdermanext
```

Pushing to `main` deploys to **live**, and pushing to `dev` deploys to **staging** (once a
`staging` environment is set up). To deploy by hand, go to Actions → Deploy → Run workflow and
pick a branch and an environment.

The workflow ([.github/workflows/deploy.yml](../.github/workflows/deploy.yml)):

1. Runs lint, the type check and the unit tests ([ci.yml](../.github/workflows/ci.yml)). If any
   fail, it stops there: nothing touches the database or the server. Pull requests run the same
   check.
2. Applies new migrations from `supabase/migrations/` to the environment's Supabase database, if
   `SUPABASE_DB_URL` is set (see Database migrations).
3. Builds the app on GitHub with that environment's `.env.production`, as a standalone bundle:
   `server.js` plus only the `node_modules` it needs.
4. Uploads the bundle over SSH, as the subscription's own user (never root), to
   `keshdermanext/releases/<timestamp>-<commit>`.
5. Points `current` at the new release and restarts it under PM2.
6. Checks that the new build is answering. If it isn't within 60 seconds, the workflow switches
   back to the previous release and the run fails.

**Why the build runs on GitHub, not on the server** (rnch.org builds on the server). rnch.org
prerenders from a SQLite file that only exists on the server. KeshDerma's database is Supabase,
which the runner can reach just as well. So the server needs no `npm install`, no build tools and
no spare memory for `next build`, and a deploy can't slow down rnch.org.

All secrets and settings live on GitHub. The server only gets:

- the built bundle, never the source repository
- its `.env.production` file (mode 600), which `server.js` reads when it starts

The server never holds git credentials, a GitHub token or the SSH private key.

```
keshdermanext/
├── current -> releases/20261114120000-abc1234
├── releases/
│   ├── 20261114120000-abc1234/   server.js, node_modules/, .next/, public/, .env.production, REVISION
│   └── …                          the newest KEEP_RELEASES are kept
├── ecosystem.config.js           rewritten by every deploy
└── .environment                  which environment owns this folder
```

Nothing on the server needs backing up: every release can be rebuilt from git, and all data is in
Supabase.

## Server setup

### The user, PM2 and the deploy key

These come from rnch.org's server setup (its `deploy/README.md`, steps 1–4) and need nothing new:
SSH access with `/bin/bash`, PM2 installed in `~/.npm-global` with Plesk's Node.js 22,
`pm2 startup`, and the deploy key in `~/.ssh/authorized_keys`. Both apps run under that user's PM2,
so `pm2 ls` lists `rnchnext` and `keshdermanext`. Each deploy restarts only its own app, and
`pm2-logrotate`, if rnch.org's setup installed it, covers both.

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
   folder itself, which would put `keshdermanext` inside the web root. Set it to
   `keshderma.scriptertech.net/httpdocs` so the app folder sits next to the web root, the way
   rnch.org's `rnchnext` does.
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
   redirect from HTTP in **Hosting Settings**. The site sends HSTS, so it must stay on HTTPS.

The bundle is built on Linux x64 with Node 22, the same as Plesk's Node.js 22 on this server.
`sharp`, which resizes uploaded images, ships as a prebuilt binary for that platform.

## GitHub setup

**Once per repository:** set `PROJECT_NAME` as a repository variable (not on an environment) to
the bare project name. The deploy adds `next`, so `keshderma` gives the folder `keshdermanext`.

**Once per environment:** create `live` (and `staging` if you want one) under Settings →
Environments. Set **Deployment branches** to `main` only for live and `dev` only for staging. For
live, add **Required reviewers** too if you want a manual approval before each deploy.

| Name | Kind | Value |
| --- | --- | --- |
| `APP_ENV_FILE` | secret | The whole runtime `.env`, in the format of `.env.example`, with this environment's real URLs and keys. The deploy checks that it sets the Supabase URL and keys, `NEXT_PUBLIC_SITE_URL`, and an `APP_TOKEN_SECRET` and `CRON_SECRET` of at least 32 characters each. |
| `SSH_PRIVATE_KEY` | secret | The private deploy key: the same one as rnch.org's `SSH_PRIVATE_KEY`. GitHub can't copy secrets between repositories, so paste it again. rnch.org's `setup-deploy-key.sh` keeps it on the server in `~/.ssh/github_actions_deploy`. |
| `SSH_KNOWN_HOSTS` | secret | The server's host key lines, so the runner can verify the server |
| `SUPABASE_DB_URL` | secret | Optional. The Supabase **session pooler** connection string. When set, each deploy applies new migrations first (see Database migrations). |
| `PROJECT_NAME` | repository variable | `keshderma`. Set it once on the repo, not per environment. |
| `DOMAIN` | variable | The site's domain: `keshderma.scriptertech.net` |
| `SUBSCRIPTION_DOMAIN` | variable | The Plesk subscription the domain belongs to: `rnch.scriptertech.net`. The app then goes in `/var/www/vhosts/<SUBSCRIPTION_DOMAIN>/<DOMAIN>/<PROJECT_NAME>next`. Leave it unset for a domain with its own subscription, which uses `/var/www/vhosts/<DOMAIN>/<PROJECT_NAME>next`. |
| `SSH_HOST` | variable | The server's IP, the same as rnch.org's |
| `SSH_USER` | variable | rnch.org's subscription user. `root` is refused. |
| `APP_PORT` | variable | `3400`, the port PM2's process listens on and nginx proxies to. Every Node app on the server needs its own: rnch.org uses 3300, so give staging another one too. |
| `PM2_APP_NAME` | variable | `keshdermanext`. Defaults to `<PROJECT_NAME>next-<environment>`. |
| `SSH_PORT` | variable | Optional, defaults to `22` |
| `KEEP_RELEASES` | variable | Optional, defaults to `5` |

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

# Check the fingerprints against `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the server.
ssh-keyscan <server> | gh secret set SSH_KNOWN_HOSTS -R $R --env $ENV
gh variable set SSH_HOST -R $R --env $ENV --body <server>
gh variable set SSH_USER -R $R --env $ENV --body <rnch.org's subscription user>
gh secret set SSH_PRIVATE_KEY -R $R --env $ENV < <rnch.org's deploy key file>

# Keep this file outside the repo: `next build` would also read a .env.production.local in the project.
gh secret set APP_ENV_FILE    -R $R --env $ENV < ~/env-files/keshderma-$ENV.env
gh secret set SUPABASE_DB_URL -R $R --env $ENV --body 'postgresql://postgres.<ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres'
```

Before anything else, the deploy logs in to the server with these settings and checks that the
domain's folder exists. A wrong key, user or domain fails there, before migrations run.

Each folder records which environment owns it. A deploy into a folder another environment owns
is refused, so a wrong `DOMAIN` can't send `dev` code to live.

A changed setting takes effect on the next deploy. Values starting with `NEXT_PUBLIC_` are compiled
into the build, and the rest are read when the server starts. To apply a change without new code,
run the workflow by hand.

## Database migrations

With `SUPABASE_DB_URL` set, each deploy runs `supabase db push` against that database before the
build. It applies the migrations in `supabase/migrations/` that the database hasn't had yet, and
never loads the seed files.

- **Use the session pooler string.** In Supabase, open **Connect → Session pooler** and copy the
  URI. Supabase's direct connection (`db.<ref>.supabase.co`) is IPv6-only, and GitHub's runners
  have no IPv6.
- **Migrations run before the build**, because the build prerenders public pages from the live
  database and new code may read new columns. A build that fails afterwards leaves the migrations
  applied while the old release keeps serving. Write migrations the old code can live with:
  add columns and tables first, and drop old ones in a later deploy.
- **They only move forward.** To undo one, write a new migration. For a bad data change, restore
  from Supabase's backups (**Database → Backups**). Point-in-time recovery needs the Pro plan and
  its add-on.

Without `SUPABASE_DB_URL`, the deploy prints a notice and skips this step. Then push migrations
yourself before merging code that needs them:

```bash
pnpm exec supabase db push --remote='<session pooler URI>' --dry-run   # list what would run
pnpm exec supabase db push --remote='<session pooler URI>'
```

## First deploy

Set up Supabase first, as described in the main README under "Going live": create the project,
apply the migrations (the first deploy does it if `SUPABASE_DB_URL` is set), configure the scheduled
jobs and create the first owner account. Then:

1. Run the Deploy workflow, or push to `main`.
2. Point the Razorpay and WhatsApp webhooks at `https://<DOMAIN>/api/razorpay/webhook` and
   `https://<DOMAIN>/api/whatsapp/webhook`.
3. Check that `app_base_url` in `app_private.config` is `https://<DOMAIN>`, so the scheduled jobs
   call the live site.
4. Create a free [UptimeRobot](https://uptimerobot.com) monitor for `https://<DOMAIN>/en` that
   alerts your email or WhatsApp.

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

Rolling back code doesn't roll back migrations (see Database migrations). The site is down for a
second or two during each restart.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| The Check job fails | Lint, type or unit test errors. Its log shows them, and nothing was deployed. Run `pnpm lint`, `pnpm typecheck` and `pnpm test` locally. |
| `… is not set for live` | A secret or variable from GitHub setup is missing on that environment |
| `… does not exist on the server` | `DOMAIN` or `SUBSCRIPTION_DOMAIN` doesn't match the folders under `/var/www/vhosts` |
| Migrations fail with a network error | `SUPABASE_DB_URL` is the direct connection. Use the session pooler string. |
| Build fails reading data | The build prerenders from Supabase: check the Supabase URL and keys in `APP_ENV_FILE`, and that migrations have been applied |
| `The server's host key doesn't match SSH_KNOWN_HOSTS` | Redo `SSH_KNOWN_HOSTS` |
| `The server refused SSH_PRIVATE_KEY` | `SSH_PRIVATE_KEY` or `SSH_USER` isn't the pair rnch.org deploys with |
| `did not start serving` | It was rolled back automatically. The PM2 log is in the run. A port another app already uses (rnch.org: 3300) is a common cause. |
| `502 Bad Gateway` | PM2 isn't running the app, or nginx proxies to a different port than `APP_PORT`. Check `pm2 ls` as the subscription user. |
| Plesk's "Domain Default page" | The nginx directives aren't saved for the domain, or **Proxy mode** is still on |
| `413 Request Entity Too Large` on upload | `client_max_body_size` is missing (The domain, step 2) |
| `Invalid Server Actions request` | nginx isn't forwarding `Host` (The domain, step 2) |
| Logs | `pm2 logs keshdermanext --lines 100`, as the subscription user |
