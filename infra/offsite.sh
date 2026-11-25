#!/usr/bin/env bash
# Copies the database backups off this machine to Cloudflare R2 with
# rclone, so losing the VM loses nothing. Cron runs it daily
# (infra/server-setup.sh). Uploaded files already live in R2 (lib/storage.ts).
#
# OFFSITE_REMOTE is an rclone `crypt` remote over the pn-backups bucket, so
# Cloudflare only ever sees encrypted bytes. Setup, with its own token:
# docs/DEPLOYMENT.md "R2" → Step 4.
#
# backups/last/: every 12-hour dump, mirrored (sync), so R2 keeps the same
# 30 days as this disk. (daily/weekly/monthly are links to the same files.)
set -euo pipefail
cd "$(dirname "$0")/.."
REMOTE="${OFFSITE_REMOTE:-pn-offsite:}"
set -a; . infra/.env; set +a

rclone sync "infra/${BACKUP_DIR#./}/last" "${REMOTE}backups" --skip-links --transfers 4
echo "offsite copy done $(date -u +%FT%TZ)"
