# Launch

Production (`peacenursery.in`, VM `129.203.37.151`) is running with **test data** for now. This is the list for going live: finish the setup, then wipe the test data and start again with a clean database.

Server commands run from `/srv/peacenursery/app` (`ssh peacenursery`), with:

```bash
C="docker compose -f infra/docker-compose.yml -f infra/docker-compose.server.yml --env-file infra/.env"
```

## 1. Before launch day

- [ ] **DNS:** `peacenursery.in` and `www` are A records to `129.203.37.151`, proxied by Cloudflare with SSL mode **Full (strict)**. Caddy takes the visitor's address from Cloudflare only (`infra/Caddyfile`); if Cloudflare's ranges change (cloudflare.com/ips), update them there.
- [ ] **Secrets in the password manager:** the three lines of `~/BACKUP-SECRETS.txt` on the server (pgBackRest passphrase, rclone password and salt), then `rm ~/BACKUP-SECRETS.txt`. Also `.env` and `infra/.env`.
- [ ] **Images:** `media.peacenursery.in` is active on the `peacenursery` bucket, `R2_PUBLIC_URL="https://media.peacenursery.in"` in `.env`, and the bucket's `r2.dev` URL is disabled (`docs/DEPLOYMENT.md` "R2" Step 5).
- [ ] **R2 CORS** on both app buckets has `https://peacenursery.in` and `https://www.peacenursery.in` ("R2" Step 2). Check by uploading a product photo in `/admin`.
- [ ] **Cashfree live:** `CASHFREE_ENV="production"`, live `CASHFREE_APP_ID` / `CASHFREE_SECRET_KEY`, webhook `https://peacenursery.in/api/cashfree/webhook` set in the dashboard.
- [ ] **Google Maps:** both keys in the server's `.env` were refused by Google on 2 Jan 2027, so no map or address search works until they are replaced. In Google Cloud, on a project with an Indian billing account:
  1. Turn on **Maps JavaScript API**, **Places API (New)** and **Geocoding API**.
  2. Browser key: websites `https://peacenursery.in/*` and `https://www.peacenursery.in/*`, and only those three APIs. It goes in `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`.
  3. Server key: IP address `129.203.37.151`, Geocoding API only. It goes in `GOOGLE_MAPS_SERVER_API_KEY`.
  4. Quotas: cap each of the three at 2,000 requests a day, which stays inside India's 70,000 free a month.
  5. Deploy after changing them: the browser key is built into the site.
- [ ] **WhatsApp:** the token shared in a chat is rotated; sign-in, delivery-code and order-update templates are approved; `WHATSAPP_ONLY_TO=""`.
- [ ] **Old shared tokens:** the R2 app token shared on 25 Nov is rolled.
- [ ] **`.env` has no** `DEV_OTP_CODE` or `S3_ENDPOINT` line.
- [ ] **Resend:** the sending domain is verified (email sign-in codes and order mail).
- [ ] **Old shared VM:** remove the `peacenursery.in` block from `D:\Coding\projects\infra\edge\Caddyfile`, copy it to that VM and reload its Caddy (it keeps trying to renew a certificate it can't get).
- [ ] **Load test** against production while it still has test data:
  ```bash
  PN_BASE_URL=https://peacenursery.in USERS=2000 RAMP=60 DURATION=120 bun scripts/load-test.ts
  ```
  Watch `docker stats` on the server meanwhile.
- [x] **Restore drill** (done 1 Jan 2027 on a temporary copy: all 74 tables matched live) ("Backups" → "Restore to a moment" in `docs/DEPLOYMENT.md`), on a copy, not on production.

Every `.env` change needs `infra/deploy.sh` afterwards: `NEXT_PUBLIC_*` values and the image host are read at build time.

## 2. Launch day: start again with a clean database

The site is down for about 10 minutes. Everything made during testing goes: users, orders, nurseries, products, and the backups of that data. That's the point. If anything from testing should stay, export it first.

1. **Stop the stack** (the database volume stays for now):
   ```bash
   $C down
   ```
2. **Delete the test database:**
   ```bash
   docker volume rm peacenursery_pgdata
   ```
3. **Delete the test backups.** A new database can't continue the old one's backup history: the first deploy would refuse it.
   ```bash
   rclone purge r2:pn-pgbackrest/peacenursery     # pgBackRest: base backups + WAL of the test database
   rclone purge r2:pn-backups                     # the encrypted pg_dump copies
   sudo rm -rf infra/backups/*                    # the pg_dump files on this disk
   ```
   Never purge the buckets themselves or add a lifecycle rule to `pn-pgbackrest`.
4. **Deploy:** a new empty database, a new backup repository with its first full backup, the migrations, then everything else.
   ```bash
   infra/deploy.sh
   ```
   It must end with `deployed <commit>`. Check the backups started over:
   ```bash
   $C exec -T -u postgres postgres pgbackrest info    # status: ok, one full backup from today
   ```
5. **Starting data:** roles, categories, the four shops, the catalogue, prices, stock, offers, and the first accounts. In `.env`, set the three `SEED_*` lines first (see `.env.example`), then:
   ```bash
   $C run --rm migrate bun prisma/seed.ts
   ```
   It writes this data once per database. Running it again never undoes or brings back what was changed or removed in `/admin`.
6. **Photos:**
   ```bash
   $C run --rm migrate bun --preload ./scripts/harness/preload.ts scripts/upload-photos.ts
   $C run --rm migrate bun --preload ./scripts/harness/preload.ts scripts/upload-home-plants.ts
   ```
7. **Sign in** on `https://peacenursery.in` as each Super Admin and shop owner: the code goes to that inbox. Each shop then checks its stock counts in its panel before customers arrive.
8. **Test files in R2 (optional):** photos uploaded during testing stay in the `peacenursery` and `peacenursery-private` buckets, unused. Delete them in the Cloudflare dashboard if you want the space back.

## 3. After launch

- **First day:**
  - Place one real order with a live payment, then refund it from `/admin`.
  - Check that the order email and WhatsApp updates arrive.
- **Daily for the first week:**
  - `$C logs --since 24h app | grep -i error`
  - `df -h`
- **Weekly:**
  - `$C exec -T -u postgres postgres pgbackrest info`: the newest WAL should be minutes old.
  - `tail /srv/peacenursery/pgbackrest.log /srv/peacenursery/offsite.log`
- **Monthly:**
  - A restore drill.
  - `docker system prune` if the disk is past 70%.

There is no alert yet if a nightly backup fails, so the weekly check is the only safety net.
