#!/usr/bin/env bash
# Activates a release on the server. The deploy workflow builds the app on
# GitHub as a standalone bundle (server.js plus only the node_modules it needs,
# with the environment's .env.production), uploads it to releases/<id>.tgz and
# pipes this script in over SSH. The server only needs bash, tar, curl, node and
# pm2: no git checkout, no npm install, no build, no GitHub tokens.
#
# Usage: remote-deploy.sh <deploy_path> <environment> <release_id> <pm2_app_name> <app_port> [keep_releases]
set -euo pipefail

deploy_path=$1
environment=$2
release_id=$3
app_name=$4
app_port=$5
keep_releases=${6:-5}

if [ "$(id -u)" = 0 ]; then
  echo "::error::Refusing to deploy as root. Use the subscription's own user."
  exit 1
fi

# Non-interactive SSH sessions skip ~/.bashrc. Plesk keeps Node in
# /opt/plesk/node/<version>, a non-root user's npm globals (pm2) live in
# ~/.npm-global, and nvm needs sourcing.
for dir in /opt/plesk/node/22/bin "$HOME/.npm-global/bin"; do
  if [ -d "$dir" ]; then PATH="$dir:$PATH"; fi
done
if ! command -v pm2 >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then
  set +u; . "$HOME/.nvm/nvm.sh"; set -u
fi
for bin in node pm2 curl tar; do
  command -v "$bin" >/dev/null 2>&1 || { echo "::error::$bin is not installed on the server (or not on PATH)"; exit 1; }
done
node -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)' \
  || { echo "::error::Next.js 16 needs Node 20.9 or newer; the server has $(node -v)"; exit 1; }
node_bin=$(command -v node)

cd "$deploy_path"
release="releases/$release_id"

# The folder comes from DOMAIN, so a wrong DOMAIN could point staging at
# production. Each folder remembers which environment owns it.
owner=$(cat .environment 2>/dev/null || true)
if [ -n "$owner" ] && [ "$owner" != "$environment" ]; then
  rm -f "$release.tgz"
  echo "::error::$deploy_path belongs to $owner, not $environment. Check DOMAIN on the $environment environment."
  exit 1
fi
echo "$environment" > .environment

mkdir -p "$release"
tar -xzf "$release.tgz" -C "$release"
rm -f "$release.tgz"
chmod 600 "$release/.env.production"

previous=$(readlink current 2>/dev/null || true)

# Until the new release is switched on, the site keeps serving the previous
# one, so a failure before then only has to remove its own folder.
live=0
abandon() { [ "$live" = 1 ] || rm -rf "$release"; }
trap abandon EXIT

# PM2 runs whatever `current` points at; server.js loads that release's
# .env.production on startup.
cat > ecosystem.config.js <<EOF
module.exports = {
  apps: [{
    name: "$app_name",
    cwd: "$deploy_path/current",
    script: "$deploy_path/current/server.js",
    interpreter: "$node_bin",
    env: { NODE_ENV: "production", HOSTNAME: "127.0.0.1", PORT: "$app_port", NEXT_TELEMETRY_DISABLED: "1" },
  }],
};
EOF

activate() {
  ln -sfn "$1" current.next
  mv -Tf current.next current
  # A single fork-mode process restarts on reload anyway, so delete + start costs
  # no extra downtime and always picks up the ecosystem file as written.
  pm2 delete "$app_name" >/dev/null 2>&1 || true
  pm2 start ecosystem.config.js >/dev/null
}

# Static files live under the build ID, so a 200 here means this release's
# build is the one answering, not a leftover process.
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
fi
exit 1
