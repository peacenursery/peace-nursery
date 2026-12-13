# Launch

Production (`peacenursery.in`, VM `129.203.37.151`) is running with **test data** for now. This is the list for going live: finish the setup, then wipe the test data and start again with a clean database.

Server commands run from `/srv/peacenursery/app` (`ssh peacenursery`), with:

```bash
C="docker compose -f infra/docker-compose.yml -f infra/docker-compose.server.yml --env-file infra/.env"
```

## 1. Before launch day

- [ ] **DNS:** `peacenursery.in` and `www` are A records to `129.203.37.151`, **DNS only (grey cloud)**. Check: `dig +short peacenursery.in` prints the VM's IP, and `curl -sI https://peacenursery.in | grep -i server` says `Caddy`, not `cloudflare`.
- [ ] **Secrets in the password manager:** the three lines of `~/BACKUP-SECRETS.txt` on the server (pgBackRest passphrase, rclone password and salt), then `rm ~/BACKUP-SECRETS.txt`. Also `.env` and `infra/.env`.
- [ ] **Images:** `media.peacenursery.in` is active on the `peacenursery` bucket, `R2_PUBLIC_URL="https://media.peacenursery.in"` in `.env`, and the bucket's `r2.dev` URL is disabled (`docs/DEPLOYMENT.md` "R2" Step 5).
- [ ] **R2 CORS** on both app buckets has `https://peacenursery.in` and `https://www.peacenursery.in` ("R2" Step 2). Check by uploading a product photo in `/admin`.
- [ ] **Cashfree live:** `CASHFREE_ENV="production"`, live `CASHFREE_APP_ID` / `CASHFREE_SECRET_KEY`, webhook `https://peacenursery.in/api/cashfree/webhook` set in the dashboard.
- [ ] **WhatsApp:** the token shared in a chat is rotated; sign-in, delivery-code and order-update templates are approved; `WHATSAPP_ONLY_TO=""`.
- [ ] **Old shared tokens:** the R2 app token shared on 25 Nov is rolled.
- [ ] **`.env` has no** `DEV_OTP_CODE` or `S3_ENDPOINT` line.
- [ ] **Resend:** the sending domain is verified (email sign-in codes and order mail).
- [ ] **Old shared VM:** remove the `peacenursery.in` block from `D:\Coding\projects\infra\edge\Caddyfile`, copy it to that VM and reload its Caddy (it keeps trying to renew a certificate it can't get).
- [ ] **Minimal seed:** `prisma/seed.ts` always adds the test world (the 4 scenario nurseries and their products). Launch needs a seed with only what the app can't run without: roles, permissions and role mappings, product types, categories, size standards, customer segments. Build it before section 2.
- [ ] **Load test** against production while it still has test data:
  ```bash
  PN_BASE_URL=https://peacenursery.in USERS=2000 RAMP=60 DURATION=120 bun scripts/load-test.ts
  ```
  Watch `docker stats` on the server meanwhile.
- [ ] **Restore drill** once ("Backups" → "Restore to a moment" in `docs/DEPLOYMENT.md`), on a copy, not on production.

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
5. **Minimal seed** (from section 1; replace with its real command once it exists):
   ```bash
   $C run --rm migrate bun prisma/seed.ts --minimal
   ```
6. **First admin:** sign in on `https://peacenursery.in` with your email, then:
   ```bash
   $C run --rm migrate bunx tsx scripts/grant-admin.ts <your email> SUPER_ADMIN
   ```
7. **Real content** from `/admin`: your outlets and their delivery areas, products and photos, prices and rules, home page content.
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
