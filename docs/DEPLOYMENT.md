# Deployment

Decided 17 Nov 2026: **₹0 hosting for the first 6 months.** Changed 25 Nov 2026: Supabase is gone. The app and Postgres run in Docker on one Oracle Cloud VM; files and offsite backups live in Cloudflare R2. Changed 28 Nov 2026: Postgres ships its WAL to R2 every minute (pgBackRest), so a restore can go back to any second of the last ~2 weeks. Changed 11 Dec 2026: the app gets **its own VM** (a second Oracle account), not the one shared with the owner's other projects.

| Environment | Runs on | Who uses it |
|---|---|---|
| **Production** | Its own Oracle Cloud A1 VM (2 OCPU, 12 GB, Ubuntu 24.04, arm64) | Real customers |
| **Testing** | None yet | Team, client demos |
| **Local dev** | `bun dev` + the Postgres and `s3` containers (`--profile dev`) | Developers |

Vercel can't run this app any more: realtime holds a Postgres `LISTEN` connection and a long-lived stream per browser, which needs a long-running server.

## Where things stand (11 Dec 2026)

Production runs with test data until launch. The launch list (setup left to do, then a clean database): `docs/LAUNCH.md`.

| | Status |
|---|---|
| Code: own auth, R2, realtime, WhatsApp, Docker, CI | ✅ on `main` |
| R2 buckets `peacenursery` (public) and `peacenursery-private` | ✅ working (`scripts/r2-check.ts` passes on the real buckets) |
| R2 CORS (`GET, PUT` + `content-type`) on both | ⬜ "R2" Step 2 |
| R2 `pn-backups` + `pn-pgbackrest` buckets + their own token | ⬜ "R2" Step 4, when the server exists |
| Custom domain `media.peacenursery.in` | ⬜ before launch, "R2" Step 5 |
| Oracle VM, DNS, first deploy | ⬜ "First deploy" |
| CI/CD deploys | ⬜ `docs/CICD.md` (secrets + `DEPLOY_ENABLED`) |
| WhatsApp: rotate the token (shared in a chat), Utility templates for order updates | ⬜ "Phone sign-in" |
| Empty `WHATSAPP_ONLY_TO` and `DEV_OTP_CODE` | ⬜ before launch |

## What runs where

All of it is `infra/docker-compose.yml`, plus `infra/docker-compose.server.yml` on the server (`deploy.sh` adds it):

| Service | Image | Job |
|---|---|---|
| `postgres` | `postgres:17-alpine` locally; on the server `infra/postgres` (`postgres:17-bookworm` + pgBackRest) | The database. Listens on 127.0.0.1 only. On the server it archives every WAL segment to R2 within a minute. |
| `backup` | `prodrigestivill/postgres-backup-local:17-alpine` | `pg_dump` every 12 h into `infra/backups/`, kept 30 days |
| `app` | built from `Dockerfile` (Next.js standalone) | The site, on 127.0.0.1:3000 |
| `migrate` | built from `Dockerfile` (`migrate` stage) | `prisma migrate deploy`, run by each deploy |
| `caddy` | `caddy:2-alpine` | Server only. HTTPS on 80/443, gets and renews the certificate itself (`infra/Caddyfile`) |
| `cron` | `alpine` | The 5 scheduled jobs in `infra/crontab` |
| `s3` | `rustfs/rustfs` | Laptops and CI only (`--profile dev`): an S3 server standing in for R2 |

What replaced Supabase:

| Was | Now | Code |
|---|---|---|
| Supabase Auth | Our own sessions (random token in an HttpOnly cookie, SHA-256 in `Session`) and 6-digit codes (`SignInCode`, keyed hashes, 5 min, 3 tries) | `lib/session.ts`, `lib/sign-in-codes.ts`, `lib/actions/auth.ts` |
| Supabase password login | scrypt from `node:crypto` | `lib/password.ts` |
| Send SMS Hook → WhatsApp | WhatsApp sent directly (Meta Cloud API) | `lib/phone-otp.ts` |
| Supabase Storage | Cloudflare R2: public catalogue bucket, private customer bucket, SigV4-signed PUT and GET URLs (`aws4fetch`) | `lib/storage.ts`, `app/api/upload` |
| Supabase Realtime | Postgres `LISTEN/NOTIFY` → Server-Sent Events | `lib/realtime.ts`, `app/api/realtime`, `lib/use-nudge.ts` |

Tests: `scripts/smoke/57-storage-realtime.test.ts`, `scripts/smoke/59-sign-in.test.ts`.

## Environment variables

Two files on the server, both gitignored:

- **`.env`** (repo root, from `.env.example`): the app's settings. `NEXT_PUBLIC_*` values are baked in at build time, so a change needs a deploy.
- **`infra/.env`** (from `infra/.env.example`): Postgres password, `DOMAIN`, backup schedule, and the same `CRON_SECRET`.

Inside the stack the app reaches Postgres as host `postgres`; compose sets that over whatever `.env` says. `.env`'s `DATABASE_URL` (127.0.0.1) is used by the build and by scripts run on the host.

| Variable | Production | Testing |
|---|---|---|
| `AUTH_SECRET` | Its own value. Changing it signs everyone out. | A different value |
| `CASHFREE_*` | `CASHFREE_ENV=production` and live keys (sandbox until launch); webhook `https://<domain>/api/cashfree/webhook` | **Sandbox keys only** |
| `NEXT_PUBLIC_SITE_URL` | `https://peacenursery.in` | `https://staging.peacenursery.in` |
| `R2_*` | Buckets `peacenursery` / `peacenursery-private`, `R2_PUBLIC_URL=https://media.peacenursery.in` | Their own buckets (`peacenursery-staging`, `peacenursery-staging-private`) and URL |

---

## Local development

Postgres runs in Docker; files go to the real R2 buckets (or to the `s3` stand-in, offline).

```bash
bun install
cp .env.example .env                 # then fill it in (AUTH_SECRET, R2 keys, ...)
cp infra/.env.example infra/.env     # set POSTGRES_PASSWORD; .env's DATABASE_URL must use it and PG_PORT
docker compose -f infra/docker-compose.yml --env-file infra/.env up -d --wait postgres backup
bunx prisma migrate deploy
bun prisma db seed                   # roles, permissions and the scenario world
bun scripts/seed-test-users.ts       # test logins, password Test@12345
bun dev                              # http://localhost:3000
```

- **Sign in** with `admin@peacenursery.test` / `Test@12345`, or with a code. With `DEV_OTP_CODE=123456` in `.env` every code is `123456` and nothing is sent.
- **R2 check:** `bun --preload ./scripts/harness/preload.ts scripts/r2-check.ts`.
- **Offline (no R2):** add `--profile dev` and `s3` to the `docker compose` line, and uncomment the five stand-in lines in `.env`.
- **Tests:** with `bun dev` running, `bun test scripts/smoke` (or one file: `bun test scripts/smoke/59-sign-in`). The storage tests upload and delete a few tiny files in whichever buckets `.env` names.
- **Database URL:** `postgresql://peacenursery:<POSTGRES_PASSWORD>@127.0.0.1:<PG_PORT>/peacenursery`. A second database for experiments: `docker compose ... exec postgres createdb -U peacenursery pn_scratch`.
- **Windows:** if `bun dev` dies with `EPERM ... rename ... .next\dev\...`, something (an editor, antivirus, Windows Search) is holding a file in `.next`. Stop the server, delete `.next/dev`, start again; excluding the project folder from antivirus scans stops it for good.

## First deploy (Oracle Cloud)

The order matters: the first deploy fails on purpose if R2 backups aren't set up. `<ip>` is the new server's public IP.

1. **Create the VM.** Oracle console → **Compute → Instances → Create instance**:
   - Image **Canonical Ubuntu 24.04** (the aarch64 one); shape **VM.Standard.A1.Flex**, **2 OCPU, 12 GB**.
   - Public subnet with a public IPv4; paste your SSH public key.
   - Boot volume **100 GB**, performance left at **Balanced**. Always Free covers 200 GB of boot + block storage per account, in the home region only; the price the form shows doesn't subtract that. The default 50 GB also works but fills up sooner with Docker images and dumps.
   - "Out of capacity"? Try another availability domain, or upgrade the account to Pay-As-You-Go (Always Free resources stay ₹0, and idle instances stop being reclaimed).
   - Afterwards: **Networking → Reserved public IPs**, and attach one, so the IP survives the VM being rebuilt.
   - **Open the ports:** the instance's subnet → Security List → add ingress from `0.0.0.0/0`: TCP 80, TCP 443, UDP 443. Nothing else: Postgres is never exposed.
2. **Cloudflare.** Do "R2" Steps 1–3, and Step 4 up to the token (parts 1–3). Keep the two key pairs at hand. (Step 5, the media domain, can wait until just before launch.)
3. **Let the server read the repo.** `ssh ubuntu@<ip>`, then:
   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N "" -C peacenursery-server && cat ~/.ssh/id_ed25519.pub
   ```
   Signed in to GitHub as **`peacenursery`** (the repo's owner; a collaborator can't): repo → **Settings → Deploy keys → Add**, paste it, leave write access off.
4. **Setup script.** From your machine: `scp infra/server-setup.sh ubuntu@<ip>:`. On the server:
   ```bash
   bash server-setup.sh git@github.com:peacenursery/peace-nursery.git
   ```
   It installs Docker and rclone, opens the firewall, clones to `/srv/peacenursery/app`, makes `infra/.env` with a random Postgres password and pgBackRest passphrase, and adds the backup cron jobs. **Log out and back in** afterwards.
5. **Config.** Fill in the two files; the script's last lines say what goes where. **Copy `PGBACKREST_REPO1_CIPHER_PASS` into a password manager**: without it the backups can't be read.
   - `/srv/peacenursery/app/.env`: production values ("Environment variables" below has the differences). `NEXT_PUBLIC_SITE_URL=https://peacenursery.in`, no `DEV_OTP_CODE`, no `S3_ENDPOINT`.
   - `/srv/peacenursery/app/infra/.env`: `CRON_SECRET` (the same), and `PGBACKREST_REPO1_S3_*` from R2 Step 4.
6. **DNS.** An `A` record `peacenursery.in` → `<ip>`. On Cloudflare: proxied, SSL mode **Full (strict)**. Keep it **DNS only** until Caddy has its first certificate.
7. **Deploy.** `cd /srv/peacenursery/app && infra/deploy.sh`. The first one takes 5–10 minutes. It creates the backup repository in R2, checks WAL arrives there, takes the first full backup, builds, migrates and starts everything. If R2 is misconfigured it stops there with pgBackRest's error. Then open `https://peacenursery.in`.
8. **Second backup layer.** R2 Step 4, parts 4–5 (rclone).
9. **Data.** Either copy it from Supabase once: `OLD_URL='<supabase session pooler url>' infra/migrate-from-supabase.sh` (users keep their ids and orders; passwords can't move, so everyone signs in with a code once). Or seed: `$C run --rm migrate bun prisma db seed`.
10. **First admin.** After that person has signed in once: `$C run --rm migrate bunx tsx scripts/grant-admin.ts <email> SUPER_ADMIN`.
11. **Automatic deploys.** `docs/CICD.md` "One-time setup".

`$C` on the server, here and below, always from `/srv/peacenursery/app`:

```bash
C="docker compose -f infra/docker-compose.yml -f infra/docker-compose.server.yml --env-file infra/.env"
```

Never run a compose command on the server without **both** files: the first one alone is the laptop setup, and can swap the database onto the laptop's Postgres image, which has no backups.

## R2 (files and offsite backups)

One Cloudflare account, four buckets, two API tokens. The free tier covers 10 GB stored, a million writes and ten million reads a month, with no egress fees.

| Bucket | Public access | Holds | Token |
|---|---|---|---|
| `peacenursery` | **On**, through `media.peacenursery.in` (the `r2.dev` URL until then) | Product, category, collection and banner images | app |
| `peacenursery-private` | **Off** | Review photos, complaint evidence, chat attachments, avatars, delivery proofs | app |
| `pn-backups` | **Off** | Encrypted daily `pg_dump` copies (`infra/offsite.sh`) | backups |
| `pn-pgbackrest` | **Off** | Encrypted pgBackRest repository: base backups + every WAL segment (point-in-time restore) | backups |

The app token can't reach `pn-backups`, and the backups token can't reach the app's buckets. So a leaked `.env` can't delete the backups, and a leaked server rclone config can't touch customer photos.

### Step 1: the private bucket

1. Cloudflare dashboard → **R2 Object Storage** → **Create bucket**.
2. Name `peacenursery-private`, location **Asia-Pacific (APAC)** (same as `peacenursery`), storage class Standard → **Create bucket**.
3. Open it → **Settings**:
   - **Public Development URL**: leave **disabled**.
   - **Custom Domains**: add none.

### Step 2: CORS on both app buckets

The browser uploads straight to R2, so each app bucket must allow a cross-origin `PUT` from the site. Do this on `peacenursery` **and** on `peacenursery-private`:

1. R2 → the bucket → **Settings** → **CORS Policy** → **Edit**.
2. Replace the policy with this, then **Save**:
   ```json
   [
     {
       "AllowedOrigins": ["http://localhost:3000", "https://peacenursery.in", "https://www.peacenursery.in"],
       "AllowedMethods": ["GET", "PUT"],
       "AllowedHeaders": ["content-type"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
   Add the staging origin (`https://staging.peacenursery.in`) once that site exists. `localhost:5173` and `localhost:5174` in the current policy belong to other projects and can stay.
3. Check: the policy shows `GET, PUT` under Allowed Methods.

### Step 3: the app's API token

The token in the 25 Nov 2026 screenshots was shared in a chat. **Roll it first**: R2 → **Manage API tokens** → that token → **Roll**, or delete it.

1. R2 → **Manage API tokens** → **Create API token** (R2 token, not a general Cloudflare token).
2. Name `peacenursery-app`. Permissions **Object Read & Write**. **Specify bucket(s)**: `peacenursery` and `peacenursery-private`. TTL: forever.
3. **Create**, then copy into the server's `.env` (shown only once):
   ```bash
   R2_ACCOUNT_ID="<the hex id in the S3 API URL, https://<id>.r2.cloudflarestorage.com>"
   R2_ACCESS_KEY_ID="<Access Key ID>"
   R2_SECRET_ACCESS_KEY="<Secret Access Key>"
   R2_PUBLIC_BUCKET="peacenursery"
   R2_PRIVATE_BUCKET="peacenursery-private"
   R2_PUBLIC_URL="https://pub-<…>.r2.dev"   # until Step 5; no trailing slash
   ```
   The `cfut_…` "Token value" isn't used. Only the S3 Access Key ID and Secret are.
4. Make sure `.env` has **no** `S3_ENDPOINT` line. That's for the local stand-in only.
5. Check:
   ```bash
   bun --preload ./scripts/harness/preload.ts scripts/r2-check.ts
   # on the server:
   $C run --rm migrate \
     bun --preload ./scripts/harness/preload.ts scripts/r2-check.ts
   ```
   It uploads and deletes two 12-byte files and should end with `R2 is set up correctly.` Then check CORS in a browser by uploading a product photo in `/admin`.

### Step 4: the backups bucket and its token

1. **Create buckets** `pn-backups` and `pn-pgbackrest`, APAC, public access **off**.
2. Optional but worth it: on `pn-backups` only, **Settings** → **Object Lifecycle Rules** → **Add**: delete objects after **35 days**. `offsite.sh` already mirrors the server's 30 days; this is a second safety net. **Never add a lifecycle rule to `pn-pgbackrest`**: pgBackRest expires its own files, and some (`archive.info`) are written once and must stay forever.
3. **Manage API tokens** → **Create API token**: name `peacenursery-backups`, **Object Read & Write**, buckets `pn-backups` and `pn-pgbackrest` only. Its Access Key ID and Secret also go in `infra/.env` as `PGBACKREST_REPO1_S3_KEY` / `PGBACKREST_REPO1_S3_KEY_SECRET`, with `PGBACKREST_REPO1_S3_ENDPOINT=<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` (no `https://`).
4. On the server, configure rclone with that token (two remotes: `r2` talks to Cloudflare, `pn-offsite` encrypts on top of it):
   ```bash
   rclone config create r2 s3 provider=Cloudflare \
     access_key_id=<backups Access Key ID> secret_access_key=<backups Secret> \
     endpoint=https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com acl=private no_check_bucket=true

   P1=$(openssl rand -base64 32); P2=$(openssl rand -base64 32)
   echo "pn-offsite password: $P1"; echo "pn-offsite salt: $P2"
   rclone config create pn-offsite crypt remote=r2:pn-backups \
     password=$(rclone obscure "$P1") password2=$(rclone obscure "$P2")
   ```
   **Write both printed values in a password manager, not on the server.** Without them the backups in R2 can't be decrypted. If the VM is lost, a new server needs the same two values to read them.
5. Run it once and look:
   ```bash
   /srv/peacenursery/app/infra/offsite.sh
   rclone ls pn-offsite:backups | head    # readable names, through rclone
   rclone ls r2:pn-backups | head         # scrambled names: what Cloudflare sees
   ```
   After that, cron runs it daily at 04:00 UTC (`server-setup.sh` added it).

### Step 5: the custom domain (before launch)

`r2.dev` is rate-limited and uncached, so production images need `media.peacenursery.in`. R2 custom domains need the **domain's DNS on Cloudflare**.

1. **Move DNS to Cloudflare** (skip this if `peacenursery.in` is already a Cloudflare zone):
   1. Cloudflare dashboard → **Add a domain** → `peacenursery.in` → **Free** plan.
   2. Cloudflare imports the existing records. **Check that every email record came across** before changing anything: `MX` and `TXT` (SPF) for the Spaceship mailbox, and Resend's `TXT`/`CNAME` (DKIM). If one is missing, mail stops.
   3. Set the site's `A` record (`peacenursery.in` → the Oracle server's IP) to **DNS only** (grey cloud). Caddy gets its own certificate and needs to be reached directly.
   4. At the registrar (Spaceship → Domain → Nameservers), replace the nameservers with the two Cloudflare gives you. It takes minutes to a few hours; Cloudflare emails when the zone is active.
2. R2 → `peacenursery` → **Settings** → **Custom Domains** → **Add** → `media.peacenursery.in` → **Continue** → **Connect domain**. Cloudflare creates the DNS record and certificate; wait for status **Active**.
3. Still on that bucket: **Public Development URL** → **Disable**, so images are only served through the cached domain.
4. Optional: Caching → Cache Rules → for `media.peacenursery.in`, **Eligible for cache**, edge TTL 1 month. Keys are timestamped, so a file never changes under the same URL.
5. In the server's `.env`: `R2_PUBLIC_URL="https://media.peacenursery.in"`, then run `infra/deploy.sh`. `next/image` reads its allowed image host at build time, so this needs a deploy, not just a restart.
6. Images already uploaded keep their old `r2.dev` URLs in the database. With none uploaded yet that's nothing to do. Otherwise rewrite them once:
   ```sql
   UPDATE "ProductMedia" SET url = replace(url, 'https://pub-<…>.r2.dev', 'https://media.peacenursery.in');
   ```
   Do the same for any other table holding those image URLs (outlet logo and banner, store images).

### How an upload works

`/api/upload` checks who's asking, the folder, the type and the size, then signs a PUT URL with that exact `Content-Type` and `Content-Length`. The browser sends the file straight to R2, and R2 refuses any other type or size. Private files are read through signed GET URLs that expire after 15 minutes (`lib/actions/media.ts`).

## CI/CD

The full guide is `docs/CICD.md`. In short: every push and pull request runs typecheck, lint, the whole smoke suite and the image build. A push to `main` then deploys over SSH, once the repo variable `DEPLOY_ENABLED` is `true` and the four `DEPLOY_*` secrets are set. The deploy key is locked to `infra/deploy.sh`. **Rollback:** `infra/deploy.sh rollback` on the server.

## Backups

Two independent layers. Use pgBackRest for any restore; the `pg_dump` files are the fallback if pgBackRest itself is broken or its passphrase is lost.

### pgBackRest: point-in-time, at most ~1 minute lost

- **Continuously:** Postgres hands each finished WAL segment (every change) to pgBackRest, which compresses, encrypts and uploads it to `pn-pgbackrest`. `archive_timeout=60` closes a segment at least once a minute while there are writes, so a lost server loses at most the last minute.
- **Nightly** (host cron from `server-setup.sh`, 21:30 UTC = 03:00 IST): a **full** backup on Sunday, a **differential** on other days. pgBackRest keeps 2 fulls and the WAL between them, so you can restore to any second of roughly the last **1–2 weeks**, and it deletes older files itself.
- **Config:** `infra/postgres/Dockerfile` (defaults), `infra/docker-compose.server.yml` (bucket, keys, passphrase from `infra/.env`). Every deploy runs `pgbackrest-ensure`, which fails the deploy if WAL doesn't reach R2.
- **If R2 is unreachable:** WAL waits on the VM's disk and goes up when R2 is back. Beyond 4 GiB waiting, pgBackRest drops it so the disk doesn't fill. Postgres keeps running, but point-in-time restore has a gap until the next full backup.

Shortcuts on the server (from `/srv/peacenursery/app`):

```bash
C="docker compose -f infra/docker-compose.yml -f infra/docker-compose.server.yml --env-file infra/.env"   # as above
PGB="$C exec -T -u postgres postgres pgbackrest"
```

**Check it's healthy** (weekly is enough):

```bash
$PGB info      # status: ok, the backups, and "wal archive min/max"; max should be minutes old
$C exec -T postgres psql -U peacenursery -d peacenursery -c \
  "select last_archived_time, last_failed_time, failed_count from pg_stat_archiver"
tail /srv/peacenursery/pgbackrest.log   # the nightly backups
```

A `last_failed_time` newer than `last_archived_time` means uploads are failing right now: `$PGB check` prints why.

**Restore to a moment** (someone deleted orders at 14:32 IST; go back to 14:30):

```bash
$C stop app cron backup postgres
$C run --rm --no-deps -u postgres postgres \
  pgbackrest --delta --type=time "--target=2026-11-28 14:30:00+05:30" --target-action=promote restore
$C up -d --wait postgres backup app cron
$PGB --type=full backup     # new timeline: start a fresh full backup from here
```

The database is now exactly as it was at 14:30:00. Leave off `--type=time` and `--target` to restore to the latest data instead.

**Server lost:** on the new server ("First deploy" steps 1–5), put the **same** `PGBACKREST_*` values in `infra/.env`, including the passphrase from the password manager, then:

```bash
$C build postgres
$C run --rm --no-deps -u postgres postgres pgbackrest restore     # latest data from R2
infra/deploy.sh
```

**Practise a restore once a month.** Run it on a copy, never on production: on a laptop, restore into a fresh volume with the same values, start Postgres, count the orders.

### pg_dump: a second copy, every 12 hours

- **Every 12 hours**, `backup` writes `infra/backups/last/peacenursery-<stamp>.sql.gz` and deletes anything older than 30 days.
- **Daily at 04:00 UTC**, `infra/offsite.sh` mirrors those backups, encrypted, to the `pn-backups` R2 bucket, so R2 also keeps 30 days. One-time setup: "R2" → Step 4.
- Uploaded files are already in R2 and aren't in these backups. R2 keeps them durable; deleting a product's photo deletes it for good.
- **Restore from the server's disk:**
  ```bash
  gunzip -cf infra/backups/last/<file>.sql.gz | $C exec -T postgres psql -U peacenursery -d peacenursery
  ```
- **Restore from R2** (server lost): on a new server with the same rclone remotes (Step 4, same two passwords):
  ```bash
  rclone copy pn-offsite:backups/<file>.sql.gz /tmp/
  gunzip -cf /tmp/<file>.sql.gz | $C exec -T postgres psql -U peacenursery -d peacenursery
  ```
- **Test a restore once a month** into a scratch database. A backup you've never restored isn't a backup.
- **Oracle boot-volume backups** (optional third layer): Oracle Console → the instance → Boot volume → Backups. 5 are free. They don't protect against losing the Oracle account itself, so they never replace the R2 copies.

## Phone sign-in and WhatsApp messages

1. The user enters a +91 number. Only Indian mobiles are accepted, which also blocks SMS-pumping fraud.
2. The server makes a code (`lib/sign-in-codes.ts`) and sends it as a WhatsApp **authentication template** through Meta's Cloud API, at about ₹0.115 + GST per code.
3. After 60 seconds the form offers **"Send by SMS instead"**. Firebase Phone Auth sends and checks an SMS in the browser, and the server verifies Firebase's token and signs the user in.

Order updates (dispatched, delivered, failed, cancelled) go on WhatsApp when `WHATSAPP_TPL_<EVENT>` is set, one **Utility** template each (`lib/order-updates.ts`). There is no SMS for order updates: in-app notifications, push and email carry the same news. Firebase sends only sign-in SMS.

Setup:

1. **Meta (WhatsApp)**
   - Create a Meta Business account and a WhatsApp Business app at developers.facebook.com.
   - Add a phone number that isn't already on WhatsApp, and create a **permanent** access token (System User).
   - **Authentication** templates, each with a **Copy code** button (Meta caps each value at 15 characters):
     - sign-in: `{{1}}` the code, `{{2}}` what it's for (the app sends `login`)
     - delivery handover: `{{1}}` the order's delivery code only
   - **Utility** templates for order updates, with the variables listed in `lib/order-updates.ts`.
   - **Rotate the token** shared in a chat on 26 Nov 2026 (System Users → Generate new token).
   - Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_OTP_TEMPLATE`, `WHATSAPP_DELIVERY_TEMPLATE`, `WHATSAPP_TPL_*`, and `WHATSAPP_OTP_LANGUAGE` (`en_US` for English (US)).
   - **Delivery reports:** app dashboard → WhatsApp → Configuration: callback `https://<domain>/api/whatsapp/webhook`, verify token `peace-nursery`, subscribe to `messages`. Set `WHATSAPP_APP_SECRET`. Meta accepts a message first and may drop it later; the reason lands in the app log and `MessageLog`.
   - Without these, dev prints codes to the server log (`[auth:dry-run]`), and production refuses phone sign-in.
   - `WHATSAPP_OTP_TEXT` (default `login`) fills the sign-in template's `{{2}}`.
   - **Testing switches.** Keep both empty in production:
     - `WHATSAPP_ONLY_TO=917631189755,…`: WhatsApp goes only to these numbers; every other send (codes, delivery codes, order updates) is skipped and logged.
     - `DEV_OTP_CODE=123456`: every sign-in code is that one and nothing is sent. The code ignores it when `NODE_ENV=production`, so it can't become a master code on the live site.
2. **Firebase** (SMS backup; optional, because the button stays hidden without it): enable Authentication → Phone, switch to Blaze (the first 10 SMS a day are free), set the SMS region policy to India only, add your domains, and set the three `NEXT_PUBLIC_FIREBASE_*` values.
3. **Email codes**: Resend (`RESEND_API_KEY`, with a verified sending domain).

There is no third-party sign-in. People sign in with an email or a mobile number, using a code or a password.

## Load test

```bash
PN_BASE_URL=https://<prod domain> USERS=2000 RAMP=60 DURATION=120 bun scripts/load-test.ts
```

It's read-only (see the header of `scripts/load-test.ts`). Run it before launch and before any big promotion. Watch `docker stats` while it runs.

## Limits to watch

| What | Limit | When it bites |
|---|---|---|
| The VM | 2 OCPU / 12 GB | Deploys build on it, so the site is slower for those few minutes. Watch `docker stats --no-stream`. |
| The VM's disk | 100 GB: the database, 30 days of dumps, Docker images | Check `df -h` monthly; `docker system prune` clears old build cache. |
| Cloudflare R2 free | 10 GB stored, 1M writes and 10M reads a month | Photos at scale. Then $0.015 per GB a month, with no egress fees. |
| Resend free | 3,000 emails a month, 100 a day | Order emails once orders pass ~50 a day |
| Meta WhatsApp | Paid per template message; new numbers start at 250 business-initiated chats a day | Order updates at volume |
