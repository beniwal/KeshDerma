#!/usr/bin/env bash
# Builds and activates a release on the server. The deploy workflow uploads the commit's source
# (plus its .env.production) to releases/<id>.tgz and pipes this script in over SSH, so the server
# only needs bash, tar, curl, node (with corepack) and pm2: no git checkout, no GitHub tokens.
#
# The build runs here rather than on GitHub: public pages are prerendered from the live MySQL
# database, which only this server can reach, and migrations must run against it.
#
# Usage: remote-deploy.sh <deploy_path> <environment> <release_id> <pm2_app_name> <app_port> [keep_releases]
set -euo pipefail

deploy_path=$1
environment=$2
release_id=$3
app_name=$4
app_port=$5
keep_releases=${6:-3}

if [ "$(id -u)" = 0 ]; then
  echo "::error::Refusing to deploy as root. Use the subscription's own user."
  exit 1
fi

# Non-interactive SSH sessions skip ~/.bashrc. Plesk keeps Node in /opt/plesk/node/<version>, a
# non-root user's npm globals (pm2) live in ~/.npm-global, and nvm needs sourcing.
for dir in /opt/plesk/node/22/bin "$HOME/.npm-global/bin"; do
  if [ -d "$dir" ]; then PATH="$dir:$PATH"; fi
done
if ! command -v pm2 >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then
  set +u; . "$HOME/.nvm/nvm.sh"; set -u
fi
for bin in node npm pm2 curl tar; do
  command -v "$bin" >/dev/null 2>&1 || { echo "::error::$bin is not installed on the server (or not on PATH)"; exit 1; }
done
node -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)' \
  || { echo "::error::Next.js 16 needs Node 20.9 or newer; the server has $(node -v)"; exit 1; }
node_bin=$(command -v node)

cd "$deploy_path"
release="releases/$release_id"
data_dir="$deploy_path/data"

# The folder comes from DOMAIN, so a wrong DOMAIN could point staging at production. Each folder
# remembers which environment owns it.
owner=$(cat .environment 2>/dev/null || true)
if [ -n "$owner" ] && [ "$owner" != "$environment" ]; then
  rm -f "$release.tgz"
  echo "::error::$deploy_path belongs to $owner, not $environment. Check DOMAIN on the $environment environment."
  exit 1
fi
echo "$environment" > .environment

mkdir -p "$release" "$data_dir"
tar -xzf "$release.tgz" -C "$release"
rm -f "$release.tgz"

# pnpm, at the version package.json pins, through Node's corepack (or npx when corepack is missing).
pnpm_version=$(node -p 'require(process.argv[1]).packageManager.split("@")[1]' "$deploy_path/$release/package.json")
if command -v corepack >/dev/null 2>&1; then
  pnpm() { COREPACK_ENABLE_DOWNLOAD_PROMPT=0 corepack "pnpm@$pnpm_version" "$@"; }
else
  pnpm() { npx --yes "pnpm@$pnpm_version" "$@"; }
fi

previous=$(readlink current 2>/dev/null || true)

# Until the new release is switched on, the site keeps serving the previous one, so a failed install
# or build only has to remove its own folder. Its migrations may already have run, though: the
# database setup goes first in the build.
live=0
abandon() {
  [ "$live" = 1 ] && return
  rm -rf "$release"
  if [ -f "backups/keshderma-$release_id.sql.gz" ]; then
    echo "::warning::$release_id's migrations may already have run. If the live site can't read the database, restore backups/keshderma-$release_id.sql.gz (deploy/README.md, Rolling back)."
  fi
}
trap abandon EXIT

# Uploads and private documents outlive releases (the database is MySQL, from DATABASE_URL in
# .env.production). The build applies migrations to the database and prerenders public pages from it.
export DATA_DIR="$data_dir" NEXT_TELEMETRY_DISABLED=1

(
  cd "$release"
  if [ -n "$previous" ] && [ -d "$deploy_path/$previous/.next/cache" ]; then
    mkdir -p .next
    cp -a "$deploy_path/$previous/.next/cache" .next/
  fi
  # The build needs dev dependencies too (tsx runs the database setup, Tailwind compiles CSS), which
  # pnpm skips when NODE_ENV is production.
  NODE_ENV=development pnpm install --frozen-lockfile --reporter=append-only

  # A consistent dump of the live database before this release's migrations (mysqldump
  # --single-transaction, while the site keeps writing). The script reads DATABASE_URL from this
  # release's .env.production.
  mkdir -p "$deploy_path/backups"
  node_modules/.bin/tsx scripts/backup.ts --db-only "$deploy_path/backups/keshderma-$release_id.sql.gz"

  # Until the move to MySQL is finished: the old SQLite database is still here, and the build may
  # import it (IMPORT_SQLITE=1). Keep a copy with SQLite's backup API, as before.
  if [ -f "$data_dir/keshderma.db" ]; then
    node -e 'require("better-sqlite3")(process.argv[1], { readonly: true }).backup(process.argv[2]).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); })' \
      "$data_dir/keshderma.db" "$deploy_path/backups/keshderma-$release_id.db"
    echo "SQLite database backed up to backups/keshderma-$release_id.db"
  fi

  pnpm build
)

# PM2 runs whatever `current` points at; Next loads that release's .env.production on startup.
cat > ecosystem.config.js <<EOF
module.exports = {
  apps: [{
    name: "$app_name",
    cwd: "$deploy_path/current",
    script: "$deploy_path/current/node_modules/next/dist/bin/next",
    args: "start",
    // The Node that ran the install and the build.
    interpreter: "$node_bin",
    env: { NODE_ENV: "production", HOSTNAME: "127.0.0.1", PORT: "$app_port", DATA_DIR: "$data_dir", NEXT_TELEMETRY_DISABLED: "1" },
  }],
};
EOF

activate() {
  ln -sfn "$1" current.next
  mv -Tf current.next current
  # A single fork-mode process restarts on reload anyway, so delete + start costs no extra downtime
  # and always picks up the ecosystem file as written.
  pm2 delete "$app_name" >/dev/null 2>&1 || true
  pm2 start ecosystem.config.js >/dev/null
}

# Static files live under the build ID, so a 200 here means this release's build is the one
# answering, not a leftover process.
serving() {
  local url
  url="http://127.0.0.1:$app_port/_next/static/$(cat "$1/.next/BUILD_ID")/_buildManifest.js"
  for _ in $(seq 1 30); do
    [ "$(curl -s -o /dev/null -m 5 -w '%{http_code}' "$url" || true)" = 200 ] && return 0
    sleep 2
  done
  return 1
}

live=1
activate "$release" || true
if serving "$release"; then
  pm2 save >/dev/null
  ls -1 releases | grep -E '^[0-9]{14}-' | sort -r | tail -n +"$((keep_releases + 1))" | while read -r old; do
    [ "releases/$old" = "$(readlink current)" ] || rm -rf "releases/$old"
  done
  if [ -d backups ]; then
    ls -1 backups | sort -r | tail -n +11 | while read -r old; do rm -f "backups/$old"; done
  fi
  echo "Live: $release_id ($environment) on port $app_port"
  exit 0
fi

echo "::error::$release_id did not start serving on port $app_port"
pm2 logs "$app_name" --lines 50 --nostream || true
if [ -n "$previous" ] && [ -d "$previous" ]; then
  activate "$previous"
  rm -rf "$release"
  if serving "$previous"; then
    pm2 save >/dev/null
    echo "Rolled back to ${previous#releases/}"
  else
    echo "::error::Rollback to ${previous#releases/} is not serving either"
  fi
  if [ -f "backups/keshderma-$release_id.sql.gz" ]; then
    echo "::warning::$release_id's migrations have already run. If the previous release can't read the database, restore backups/keshderma-$release_id.sql.gz (deploy/README.md, Rolling back)."
  fi
fi
exit 1
