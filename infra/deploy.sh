#!/usr/bin/env bash
# Deploys origin/main on this server. Run by CI over SSH (the deploy key is
# locked to this script in ~/.ssh/authorized_keys), or by hand.
#
#   infra/deploy.sh            deploy origin/main
#   infra/deploy.sh rollback   go back to the image before the last deploy
#
# Builds on this machine (native arm64), migrates, then swaps the app
# container; Postgres, backups and Caddy keep running. A few seconds of 502
# while the new app container starts.
set -euo pipefail
cd "$(dirname "$0")/.."
C="docker compose -f infra/docker-compose.yml --env-file infra/.env"

if [ "${1:-${SSH_ORIGINAL_COMMAND:-}}" = "rollback" ]; then
  docker tag peacenursery-app:previous peacenursery-app
  $C up -d --wait --no-build app
  echo "rolled back to the previous image"
  exit 0
fi

git fetch --quiet origin main
git reset --hard --quiet origin/main
echo "deploying $(git rev-parse --short HEAD): $(git log -1 --format=%s)"

$C up -d --wait postgres
docker image inspect peacenursery-app >/dev/null 2>&1 && docker tag peacenursery-app peacenursery-app:previous
$C build app migrate
$C run --rm migrate
$C up -d --wait --remove-orphans postgres backup app caddy cron

curl -fsS -o /dev/null http://127.0.0.1:3000/robots.txt
docker image prune -f >/dev/null
echo "deployed $(git rev-parse --short HEAD)"
