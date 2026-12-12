#!/usr/bin/env bash
# Nightly backup of the live MySQL database (mysqldump), uploads and private documents into
# <deploy_path>/nightly-backups,
# from a Plesk scheduled task running as the subscription's user (deploy/README.md, Nightly backups):
#
#   bash <deploy_path>/current/deploy/nightly-backup.sh <deploy_path>
#
# The folder sits next to backups/, not inside it: the deploy prunes backups/ file by file.
set -euo pipefail
# Archives hold every patient record: readable by this user only.
umask 077

deploy_path=${1:?Usage: nightly-backup.sh <deploy_path>}
deploy_path=${deploy_path%/}

# Scheduled tasks skip ~/.bashrc too, so find Node the same way remote-deploy.sh does.
for dir in /opt/plesk/node/22/bin "$HOME/.npm-global/bin"; do
  if [ -d "$dir" ]; then PATH="$dir:$PATH"; fi
done
if ! command -v node >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then
  set +u; . "$HOME/.nvm/nvm.sh"; set -u
fi
command -v node >/dev/null 2>&1 || { echo "node is not installed (or not on PATH)" >&2; exit 1; }

backup_dir=$deploy_path/nightly-backups
mkdir -p "$backup_dir"
if command -v flock >/dev/null 2>&1; then
  exec 9>"$backup_dir/.lock"
  flock -n 9 || { echo "Another backup is still running." >&2; exit 1; }
fi

cd "$deploy_path/current"
# scripts/backup.ts reads DATABASE_URL from this release's .env.production and needs mysqldump.
command -v mysqldump >/dev/null 2>&1 || { echo "mysqldump is not installed (or not on PATH)" >&2; exit 1; }
DATA_DIR=$deploy_path/data BACKUP_DIR=$backup_dir node_modules/.bin/tsx scripts/backup.ts
