#!/usr/bin/env bash
# Creates the SSH key GitHub Actions uses to log in to this server, authorizes
# it for the given user, and prints the private half for the SSH_PRIVATE_KEY
# secret. Run as root on the server:
#
#   bash setup-deploy-key.sh <username> <home-path>
#
# e.g. bash setup-deploy-key.sh keshderma /var/www/vhosts/keshderma.in
#
# The folder, key and authorized_keys are created as the user, not root.
# Safe to run again: an existing key is reused and never authorized twice.
set -euo pipefail

user=${1:-}
home=${2:-}
home=${home%/}

if [ -z "$user" ] || [ -z "$home" ]; then
  echo "Usage: $0 <username> <home-path>" >&2
  exit 1
fi

[ "$(id -u)" -eq 0 ] || { echo "Run this as root." >&2; exit 1; }
id "$user" >/dev/null 2>&1 || { echo "No such user: $user" >&2; exit 1; }
[ -d "$home" ] || { echo "No such folder: $home" >&2; exit 1; }

group=$(id -gn "$user")
ssh_dir=$home/.ssh
key=$ssh_dir/github_actions_deploy
auth=$ssh_dir/authorized_keys

# sshd reads authorized_keys from the user's real home, so a different path won't work.
real_home=$(getent passwd "$user" | cut -d: -f6)
if [ "$real_home" != "$home" ]; then
  echo "Warning: $user's home is $real_home, not $home. SSH logins will not use this key." >&2
fi
shell=$(getent passwd "$user" | cut -d: -f7)
case $shell in
  */bash|*/sh) ;;
  *) echo "Warning: $user's shell is $shell. In Plesk, set SSH access to /bin/bash or the deploy can't log in." >&2 ;;
esac

as_user() { runuser -u "$user" -- "$@"; }

# Hand back anything root created in earlier attempts.
if [ -e "$ssh_dir" ]; then chown -R "$user:$group" "$ssh_dir"; fi

[ -d "$ssh_dir" ] || as_user mkdir "$ssh_dir"
as_user chmod 700 "$ssh_dir"

# An earlier attempt left an empty folder where the key file belongs.
if [ -d "$key" ]; then rmdir "$key"; fi

if [ ! -f "$key" ]; then
  as_user ssh-keygen -q -t ed25519 -C "github-actions-deployment" -f "$key" -N ""
fi

# restrict: the key can run commands but can't open tunnels or forward ports.
as_user touch "$auth"
if ! grep -qF "$(cat "$key.pub")" "$auth"; then
  echo "restrict $(cat "$key.pub")" | as_user tee -a "$auth" >/dev/null
fi

as_user chmod 600 "$key" "$auth"
as_user chmod 644 "$key.pub"

echo
ls -la "$ssh_dir"
echo
echo "Copy everything between the lines below, including BEGIN and END, into the"
echo "GitHub secret SSH_PRIVATE_KEY:"
echo "------------------------------------------------------------------------"
cat "$key"
echo "------------------------------------------------------------------------"
