#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 server (Oracle Cloud A1, arm64).
# Run as the default `ubuntu` user:
#
#   scp infra/server-setup.sh ubuntu@<ip>:     (the repo is private, so copy the script over)
#   bash server-setup.sh git@github.com:peacenursery/peace-nursery.git
#
# Then fill in .env and infra/.env and run infra/deploy.sh once by hand.
set -euo pipefail
REPO="${1:?usage: server-setup.sh <git-clone-url>}"
DIR=/srv/peacenursery/app

echo "== packages"
# A fresh VM runs its own apt jobs right after boot: wait for their lock instead of failing.
APT="sudo apt-get -o DPkg::Lock::Timeout=300"
$APT update -qq
$APT install -y -qq git curl cron nano rclone iptables-persistent >/dev/null
# Docker never rotates logs by default; the `local` driver does, so they can't fill the disk.
[ -f /etc/docker/daemon.json ] || { sudo mkdir -p /etc/docker; echo '{"log-driver":"local"}' | sudo tee /etc/docker/daemon.json >/dev/null; }
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"

echo "== firewall: Oracle's Ubuntu image rejects everything but SSH in iptables"
for port in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null \
    || sudo iptables -I INPUT -p tcp --dport "$port" -j ACCEPT
done
sudo iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null \
  || sudo iptables -I INPUT -p udp --dport 443 -j ACCEPT
sudo netfilter-persistent save >/dev/null
echo "   also open TCP 80, 443 (and UDP 443) in the VCN security list in the Oracle console"

echo "== code"
sudo mkdir -p /srv/peacenursery && sudo chown "$USER:$USER" /srv/peacenursery
[ -d "$DIR/.git" ] || git clone "$REPO" "$DIR"
cd "$DIR"
[ -f .env ] || cp .env.example .env
[ -f infra/.env ] || {
  cp infra/.env.example infra/.env
  sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" infra/.env
  sed -i "s|^PG_SHARED_BUFFERS=.*|PG_SHARED_BUFFERS=2GB|; s|^PG_EFFECTIVE_CACHE_SIZE=.*|PG_EFFECTIVE_CACHE_SIZE=6GB|" infra/.env
  sed -i "s|^PGBACKREST_REPO1_CIPHER_PASS=.*|PGBACKREST_REPO1_CIPHER_PASS=$(openssl rand -base64 48 | tr -d '\n')|" infra/.env
}
chmod 600 .env infra/.env   # secrets: this user only
mkdir -p infra/backups
sudo chown 999:999 infra/backups    # postgres-backup-local's user
chmod +x infra/*.sh

echo "== cron: offsite dump copy 04:00 UTC; pgBackRest full Sunday / differential other days 21:30 UTC (03:00 IST)"
PGB="docker exec -u postgres peacenursery-postgres-1 pgbackrest"
# `|| true`: a new server has no crontab yet, and grep finding nothing must not stop the script.
( { crontab -l 2>/dev/null | grep -v -e infra/offsite.sh -e peacenursery-postgres-1; } || true
  echo "0 4 * * * $DIR/infra/offsite.sh >> /srv/peacenursery/offsite.log 2>&1"
  echo "30 21 * * 0   $PGB --type=full backup >> /srv/peacenursery/pgbackrest.log 2>&1"
  echo "30 21 * * 1-6 $PGB --type=diff backup >> /srv/peacenursery/pgbackrest.log 2>&1" ) | crontab -

cat <<EOF

Done. Next:
  1. Log out and back in (docker group).
  2. Edit $DIR/.env       (AUTH_SECRET, CRON_SECRET, R2, Cashfree, WhatsApp, Resend...)
     DATABASE_URL/DIRECT_URL = postgresql://peacenursery:<POSTGRES_PASSWORD from infra/.env>@127.0.0.1:5432/peacenursery
  3. Edit $DIR/infra/.env (CRON_SECRET = the same as in .env; PGBACKREST_REPO1_S3_* from R2 Step 4).
     Copy PGBACKREST_REPO1_CIPHER_PASS (generated) into your password manager now.
  4. Point the domain's DNS A record at this server's public IP (on Cloudflare: DNS only, grey cloud).
     Caddy gets the HTTPS certificate itself.
  5. Run $DIR/infra/deploy.sh
  6. For CI: add the deploy key to ~/.ssh/authorized_keys, locked to the script:
       command="$DIR/infra/deploy.sh",no-port-forwarding,no-agent-forwarding,no-pty ssh-ed25519 AAAA... github-deploy
  7. R2: buckets, CORS, tokens and offsite backups: docs/DEPLOYMENT.md "R2" (Steps 1-5).
EOF
