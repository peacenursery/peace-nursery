# Deployment

Decided 17 Nov 2026. The client wants **₹0 hosting for the first 6 months**.

| Environment | Runs on | Database / auth / storage | Who uses it |
|---|---|---|---|
| **Production** | Oracle Cloud Always Free, one **VM.Standard.A1.Flex** (4 OCPU, 24 GB, Ubuntu 24.04) | Supabase project **`prod`** (free) | Real customers |
| **Testing / preview** | Vercel Hobby (free) | Supabase project **`test`** (free) | Team, client demos |
| **Local dev** | `bun dev` | Your own Supabase project, or `test` | Developers |

Supabase free allows 2 projects, so `prod` and `test` use both. **Never point Vercel at the `prod` database.** Vercel runs the daily crons as well, and the settlements, points-expiry and reservation crons would then run twice against real money and stock.

## Why the split

- **Vercel Hobby can't carry production.** It allows 4 hours of Active CPU a month, and every storefront page renders on the server per request (`force-dynamic`, because the customer layout reads the session). The team was paused on 2 Nov 2026 for exceeding that limit, and the pause lifts on 2 Dec 2026. Hobby is also non-commercial only, and crons can run only once a day.
- **Oracle A1 is free with no CPU-time meter**, allows commercial use, and its 4 cores are enough for 30–50 users at once, with spikes to 2–3k. Under a spike the bottleneck is the Supabase free database (tiny CPU, about 200 pooler clients), not the server.
- **Render free** (sleeps after 15 minutes, 0.1 CPU), **Railway** and **Fly.io** (no free plan) were rejected.

## Environment variables

Every variable in `.env.example` is needed in both environments. These ones differ:

| Variable | Production (Oracle) | Testing (Vercel) |
|---|---|---|
| `DATABASE_URL`, `DIRECT_URL` | `prod` project | `test` project |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | `prod` project | `test` project |
| `RAZORPAY_*`, `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Live keys (test keys until launch) | **Test keys only** |
| `NEXT_PUBLIC_SITE_URL` | `https://<prod domain>` | `https://<app>.vercel.app` |
| `CRON_SECRET` | Its own value | A different value |
| `SEND_SMS_HOOK_SECRET` | From the `prod` project's hook | From the `test` project's hook |

`NEXT_PUBLIC_*` values are baked in at build time, so rebuild after changing them.

---

## Phone sign-in (WhatsApp code, SMS backup)

Supabase Auth still creates and checks every code. The flow:

1. The user enters a +91 number. Only Indian mobiles are accepted, which also blocks SMS-pumping fraud.
2. Supabase's **Send SMS Hook** posts the code to `/api/auth/sms-hook`.
3. The hook sends it as a WhatsApp **authentication template** through Meta's Cloud API, at about ₹0.115 + GST per code.
4. After 60 seconds the form offers **"Send by SMS instead"**:
   - **Firebase Phone Auth** sends and checks an SMS in the browser. The first 10 SMS a day are free, then about $0.07 each.
   - The server verifies Firebase's token, asks Supabase for a code, and the hook hands that code back to the server instead of WhatsApp (table `PhoneOtpIntercept`).
   - The server then signs the user in, so the session is always a Supabase one.

Code: `lib/phone-otp.ts`, `app/api/auth/sms-hook/route.ts`, `signInWithFirebasePhone` in `lib/actions/auth.ts`, `lib/firebase-phone.ts`. Tests: `scripts/smoke/59-phone-otp.test.ts`.

Setup, once per Supabase project (`prod` and `test`):

1. **Meta (WhatsApp)**
   - Create a Meta Business account and a WhatsApp Business app at developers.facebook.com.
   - Add a phone number that is not already on WhatsApp, and create a **permanent** access token (System User).
   - Create two templates in the **Authentication** category, each with a **Copy code** button, and wait for approval. Both take two body values, and Meta caps each value at 15 characters:
     - sign-in (e.g. `general_usecases_code`): `{{1}}` the code, `{{2}}` what it's for (the app sends `login`)
     - delivery handover (e.g. `delivery_code`): `{{1}}` the order's delivery code, nothing else. It's sent once the order is confirmed (paid, or COD placed), and again when the rider taps "Resend the code".
   - Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_OTP_TEMPLATE` and `WHATSAPP_DELIVERY_TEMPLATE`, plus `WHATSAPP_OTP_LANGUAGE` with the templates' language code (`en_US` for English (US)).
2. **Supabase**
   - Auth → Sign In / Providers → **Phone**: enable it. Provider credentials aren't needed once the hook is on.
   - Auth → **Hooks** → **Send SMS**: type HTTPS, URL `https://<site>/api/auth/sms-hook`. Copy the generated secret into `SEND_SMS_HOOK_SECRET`.
   - Supabase must be able to reach the URL, so `localhost` can't be used. Locally, either use Supabase's test phone numbers or watch for `[whatsapp:dry-run]` codes in the dev log when calling the hook yourself.
3. **Firebase** (SMS backup; optional, because the button stays hidden without it)
   - Create a Firebase project, enable **Authentication → Phone**, and switch to the **Blaze** plan (required for SMS; the first 10 a day are free). Set a budget alert.
   - Authentication → Settings:
     - **SMS region policy**: allow India only.
     - **Authorized domains**: add the Vercel and production domains.
   - Set `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID` and `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` from Project settings → Web app.

The WhatsApp phone number, the template and the Firebase project can be shared by `prod` and `test`. The hook secret is per Supabase project.

---

## Production: Oracle Cloud

### 1. Account and server

1. Sign up for Oracle Cloud. It needs an international Visa or Mastercard; RuPay is usually refused.
2. If creating the A1 server keeps failing with **"Out of capacity"**, upgrade to **Pay As You Go**:
   - Always Free resources stay ₹0, A1 capacity is easier to get, and idle free servers are not reclaimed.
   - Create only resources labelled **"Always Free-eligible"**.
   - Set **Billing → Budgets → ₹100** with an email alert.
3. Create the instance:
   - Shape **VM.Standard.A1.Flex**, **4 OCPU / 24 GB**. Don't go higher, because above that is billed.
   - Image **Canonical Ubuntu 24.04**, not 20.04, which is past end of standard support.
   - Keep the 50 GB boot volume (200 GB total is free).
   - Add your SSH key.
4. Open ports 80 and 443 in **both** firewalls. Oracle's Ubuntu image blocks everything except SSH in iptables, as well as in the VCN.
   - In the VCN: **Security List → Ingress**, add TCP 80 and TCP 443 from `0.0.0.0/0`.
   - On the server:
     ```bash
     sudo iptables -I INPUT 6 -p tcp --dport 80 -j ACCEPT
     sudo iptables -I INPUT 6 -p tcp --dport 443 -j ACCEPT
     sudo netfilter-persistent save
     ```
5. Domain: point an A record at the server's public IP. A free `<name>.duckdns.org` works until a real domain is bought.

### 2. Software

```bash
sudo apt update && sudo apt -y upgrade && sudo apt -y install git unattended-upgrades caddy
curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash - && sudo apt -y install nodejs
curl -fsSL https://bun.sh/install | bash        # repo pins bun via packageManager
sudo npm i -g pm2
```

`next start` runs on Node, and Bun runs install and the scripts. Everything used here works on ARM64.

### 3. App

```bash
git clone git@github.com:sameerkrdev/peace-nursery.git ~/app && cd ~/app
cp .env.example .env    # fill with the prod values, chmod 600 .env
bun install
bun --bun run prisma migrate deploy
bun run build
pm2 start "bun run start" --name pn
pm2 save && pm2 startup  # run the command it prints, so the app starts on boot
```

The pg pool keeps its default of 10 connections here, because `lib/prisma.ts` only caps it at 3 on Vercel. One long-lived process also makes the in-process rate limiter behave as intended.

### 4. HTTPS

Put this in `/etc/caddy/Caddyfile`, then run `sudo systemctl reload caddy`. Caddy gets and renews the certificate itself.

```
<prod domain> {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}
```

Set the Razorpay webhook to `https://<prod domain>/api/razorpay/webhook`.

### 5. Crons

Same schedules as `vercel.json`, plus the 15-minute job Vercel Hobby can't run. The times are UTC, like Vercel's. Oracle images run on UTC; check with `timedatectl`.

`~/cron.sh` (then `chmod 700 ~/cron.sh`) calls the app locally, so it skips Caddy:

```bash
#!/bin/sh
curl -fsS -m 120 -H "Authorization: Bearer <CRON_SECRET>" "http://127.0.0.1:3000/api/cron/$1" >/dev/null
```

Add these with `crontab -e`:

```
*/15 * * * * ~/cron.sh delivery-deadlines
0 1  * * *   ~/cron.sh expire-points
0 2  * * *   ~/cron.sh release-reservations
30 3 * * *   ~/cron.sh settlements
0 6  * * *   ~/cron.sh plant-care
```

A failing call prints an error, which ends up in cron's log (`grep CRON /var/log/syslog`).

### 6. Deploying a new version

```bash
cd ~/app && git pull && bun install && bun --bun run prisma migrate deploy && bun run build && pm2 reload pn
```

Production deploys from `main`. The build runs while the old version keeps serving, and `pm2 reload` then switches over.

### 7. Backups

Supabase free has **no backups**. Take a daily dump on the server:

```bash
# pg_dump must be the same major version as Supabase's Postgres or newer
# (Supabase → Settings → Infrastructure). Install it from the PGDG apt repo if
# Ubuntu's is older.
mkdir -p ~/backups
crontab -e   # add:
0 21 * * * pg_dump "<DIRECT_URL>" -Fc -f ~/backups/pn-$(date +\%F).dump && find ~/backups -name '*.dump' -mtime +14 -delete
```

That's 02:30 IST, keeping 14 days. Restore with `pg_restore -d <url> --clean <file>`. Copy a dump off the server now and then, because a lost VM takes its backups with it.

### 8. Load test

Production is the only place to load-test, since it has no CPU quota to burn:

```bash
PN_BASE_URL=https://<prod domain> USERS=2000 RAMP=60 DURATION=120 bun scripts/load-test.ts
```

It is read-only (see the header of `scripts/load-test.ts`). Run it before launch and before any big promotion. Watch the Supabase dashboard's CPU and connection count while it runs.

---

## Testing: Vercel

1. Import the GitHub repo into Vercel. It deploys every push, and each branch gets a preview URL.
2. Set the environment variables from the `test` Supabase project and Razorpay **test** keys.
3. Crons: the 4 daily jobs in `vercel.json` run on Vercel's production deployment. The 15-minute `delivery-deadlines` job is not there, because Hobby refuses sub-daily crons. In testing, the outlet panel and `/admin/deliveries` run it whenever they're opened. For a timed check, call it by hand with the `Authorization: Bearer <CRON_SECRET>` header.
4. Save the 4 h/month Active CPU quota:
   - **Never run `scripts/load-test.ts` against Vercel.**
   - Keep previews for demos and QA, not as a long-running public site.
   - Check **Usage** in the Vercel dashboard before a demo.

## Limits to watch (free plans)

| Service | Limit | When it bites |
|---|---|---|
| Supabase free (each project) | 500 MB DB, 1 GB storage, 5 GB egress, ~200 pooler clients, pauses after 7 idle days | Spike with many checkouts, or a big catalogue. Pro is $25/mo. |
| Vercel Hobby | 4 h Active CPU, 10 GB origin transfer, 1M CDN requests per month | Any real traffic on the testing site |
| Oracle Always Free | 4 OCPU / 24 GB / 200 GB in total | Not soon. Oracle can change the free tier at any time. |
| Resend free | 3,000 emails a month, 100 a day | Order emails once orders exceed about 50 a day |
