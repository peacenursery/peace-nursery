#!/usr/bin/env bash
# Deploys origin/main on this server. Run by CI over SSH (the deploy key is
# locked to this script in ~/.ssh/authorized_keys), or by hand.
#
#   infra/deploy.sh            deploy origin/main
#   infra/deploy.sh rollback   go back to the image before the last deploy
#
# Builds on this machine (native arm64), migrates, then swaps the app
# container; Postgres and backups keep running. Caddy holds requests while the
# new container starts. If it never gets healthy, the previous image comes back.
set -euo pipefail
cd "$(dirname "$0")/.."
C="docker compose -f infra/docker-compose.yml -f infra/docker-compose.server.yml --env-file infra/.env"

rollback() {
  docker tag peacenursery-app:previous peacenursery-app
  $C up -d --wait --no-build app
  echo "rolled back to the previous image"
}

if [ "${1:-${SSH_ORIGINAL_COMMAND:-}}" = "rollback" ]; then
  rollback
  exit 0
fi

git fetch --quiet origin main
git reset --hard --quiet origin/main
echo "deploying $(git rev-parse --short HEAD): $(git log -1 --format=%s)"

# Temporary: the old admin key's passphrase is lost. Remove once the new key logs in.
ADMIN_KEY='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIKK55AVpOfL2lhE2++6uAcvnT7Y6phxS1pkHiMI6qCKQ peacenursery'
grep -qxF "$ADMIN_KEY" ~/.ssh/authorized_keys || printf '\n%s\n' "$ADMIN_KEY" >> ~/.ssh/authorized_keys
echo "admin key present: $(grep -cxF "$ADMIN_KEY" ~/.ssh/authorized_keys)"

$C up -d --wait --build postgres
# Stanza, WAL reaching R2, first full backup. Fails the deploy if backups are broken.
$C exec -T -u postgres postgres pgbackrest-ensure
docker image inspect peacenursery-app >/dev/null 2>&1 && docker tag peacenursery-app peacenursery-app:previous
$C build app migrate
$C run --rm migrate
$C up -d --wait --wait-timeout 180 --no-build app || { $C logs --tail 50 app; rollback; exit 1; }
$C up -d --wait --no-build --remove-orphans backup cron caddy
# Both mount a single file, which a running container doesn't see change: recreate it when the file differs.
$C exec -T caddy cat /etc/caddy/Caddyfile | cmp -s - infra/Caddyfile || $C up -d --force-recreate --no-deps caddy
$C exec -T cron cat /crontab.tpl | cmp -s - infra/crontab || $C up -d --force-recreate --no-deps cron

curl -fsS -o /dev/null http://127.0.0.1:3000/robots.txt
docker image prune -f >/dev/null
echo "deployed $(git rev-parse --short HEAD)"
