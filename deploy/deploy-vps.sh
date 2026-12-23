#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

commit=${1:-}
[[ $# == 1 && "$commit" =~ ^[a-f0-9]{40}$ ]] || { echo 'Usage: metusk-admin-deploy <40-character commit SHA> (source tar on stdin)' >&2; exit 1; }
[[ $(id -u) == 0 ]] || { echo 'Run the installed deployment helper with sudo.' >&2; exit 1; }
base=/opt/metusk-admin
environment=/etc/metusk-admin.env
data=/var/lib/metusk-admin
[[ -f "$environment" && -L "$base/current" ]] || { echo 'Complete the existing VPS setup before enabling automatic deployment.' >&2; exit 1; }
exec 9>"$base/deploy.lock"
flock -n 9 || { echo 'Another deployment is running.' >&2; exit 1; }
previous=$(readlink -f "$base/current")
[[ -d "$previous" ]] || { echo 'The current release is missing.' >&2; exit 1; }
release=$(mktemp -d "$base/releases/$commit.XXXXXX")
chown metusk-admin:metusk-admin "$release"
chmod 750 "$release"
activated=0
rollback() {
  result=$?
  trap - ERR
  if [[ "$activated" == 1 ]]; then
    ln -s "$previous" "$base/current.rollback.$$"
    mv -Tf "$base/current.rollback.$$" "$base/current"
    systemctl restart metusk-admin.service || true
    echo 'Deployment failed; the previous code release was restored. Database backups are retained; schema changes are not automatically reversed.' >&2
  else
    echo 'Deployment failed before activation; the previous release remains selected.' >&2
  fi
  exit "$result"
}
trap rollback ERR
runuser -u metusk-admin -- tar --no-same-owner --no-same-permissions -xf - -C "$release"
[[ -f "$release/package.json" && -f "$release/package-lock.json" ]] || { echo 'The source archive is incomplete.' >&2; false; }
for file in .env .env.local .env.production .env.production.local; do
  [[ ! -e "$release/$file" && ! -L "$release/$file" ]] || { echo 'Do not ship environment files in the source archive.' >&2; false; }
done
set -a
# This root-owned file is shared with the existing systemd service.
source "$environment"
set +a
export NODE_ENV=production
export PATH="$base/node/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (major < 24 || major === 24 && minor < 15) throw new Error("Node.js 24.15 or newer is required");'
# shortcut: this VPS uses SQLite; add a verified PostgreSQL backup before enabling DATABASE_URL here.
[[ -z ${DATABASE_URL:-} ]] || { echo 'Configure a PostgreSQL backup step before using this deployment helper with DATABASE_URL.' >&2; false; }
[[ ${AUTH_DATABASE_PATH:-} == "$data/"* && -f "$AUTH_DATABASE_PATH" ]] || { echo 'AUTH_DATABASE_PATH must point to the existing persistent VPS database.' >&2; false; }
install -d -m 700 -o metusk-admin -g metusk-admin "$data/backups"
backup="$data/backups/auth-$(date -u +%Y%m%dT%H%M%SZ)-$commit.sqlite"
runuser -u metusk-admin -- node --input-type=module - "$backup" <<'JS'
import { DatabaseSync, backup } from 'node:sqlite';
const db = new DatabaseSync(process.env.AUTH_DATABASE_PATH, { readOnly: true });
try { await backup(db, process.argv[2]); } finally { db.close(); }
JS
cd "$release"
runuser -u metusk-admin -- npm ci --include=dev --no-audit --no-fund
runuser -u metusk-admin -- npm run build
runuser -u metusk-admin -- npm run auth:migrate
runuser -u metusk-admin -- npm run kyc:setup
runuser -u metusk-admin -- npm run backend:setup
ln -s "$release" "$base/current.next.$$"
mv -Tf "$base/current.next.$$" "$base/current"
activated=1
systemctl restart metusk-admin.service
healthy=0
for attempt in {1..15}; do
  login=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 3 -H 'Host: admin.metusk.com' http://127.0.0.1:3002/auth/sign-in-simple || true)
  api=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 3 -H 'Host: admin.metusk.com' http://127.0.0.1:3002/api/admin/products || true)
  if [[ "$login" == 200 && "$api" == 401 ]]; then healthy=1; break; fi
  sleep 1
done
[[ "$healthy" == 1 ]] || { echo 'The new release failed login/API health checks.' >&2; false; }
echo "Deployed $commit. Previous release: $previous. Database backup: $backup"
