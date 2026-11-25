# Peace Nursery

Plant commerce for [peacenursery.in](https://peacenursery.in), from a real
nursery in Hazaribagh, Jharkhand.

**Today** the code runs one nursery with multi-day delivery nationwide.
**Being built** is an outlet network: platform-owned and partner nurseries,
platform products (owner-controlled, priced per city, routed to any outlet)
beside outlet products (outlet-run, reviewed before going live), with outlet
and rider dashboards and Razorpay Route payouts. The plan is
[`docs/MARKETPLACE_PLAN.md`](docs/MARKETPLACE_PLAN.md).

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind v4 + shadcn/ui ·
Postgres 17 (Docker) · Cloudflare R2 · Prisma 7 · Razorpay · Resend · WhatsApp Cloud API ·
Web Push · H3 · Bun.

> Next.js 16 differs from older versions. Read `AGENTS.md` and
> `node_modules/next/dist/docs/` before changing framework-level code.

## Getting started

```bash
bun install
cp .env.example .env                 # AUTH_SECRET at least
cp infra/.env.example infra/.env     # POSTGRES_PASSWORD; match DATABASE_URL
docker compose -f infra/docker-compose.yml --env-file infra/.env --profile dev up -d --wait postgres backup s3
bun --bun run prisma migrate deploy
bun --bun run prisma db seed
bun dev                              # http://localhost:3000
```

Sign in once, then grant yourself admin:

```bash
bunx tsx scripts/grant-admin.ts you@example.com SUPER_ADMIN
```

Setup that code can't do (R2 buckets, WhatsApp templates, email domain,
Maps keys, VAPID keys) is listed in `docs/PROJECT_CONTEXT.md` §6. Deploying,
backups: `docs/DEPLOYMENT.md`. CI/CD: `docs/CICD.md`.

## Checks

```bash
bunx tsc --noEmit     # types
bun run lint          # eslint
bun run test          # smoke suite — needs `bun dev` running
bun run build         # production build
```

The smoke suite writes `pntest_` rows to the dev database and removes them at
the end. Details: `scripts/harness/README.md`.

## Docs

| File | What it is |
|---|---|
| [`docs/PRD.md`](docs/PRD.md) | Owner's requirements (v1.0) |
| [`docs/MARKETPLACE_PLAN.md`](docs/MARKETPLACE_PLAN.md) | Architecture, data model, routing, money, phases, scenarios — the plan of record |
| [`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md) | How the code works today, conventions that have caused real bugs, open setup tasks |
| [`DESIGN.md`](DESIGN.md) · [`PRODUCT.md`](PRODUCT.md) | Design direction and product brief, short form |
| [`docs/Design_System_Guide.md`](docs/Design_System_Guide.md) | Full design system: colour, type, components, voice (§40) |
| [`docs/Master_Prompt_To_Generate_Assets.md`](docs/Master_Prompt_To_Generate_Assets.md) | Brief for generating brand imagery |
| [`public/assets/nature/README.md`](public/assets/nature/README.md) | Nature cutout assets |

## Layout

```
app/(customer)   storefront          app/(admin)   admin dashboard
app/api          route handlers      lib/actions   server actions
lib/commerce     pricing/rule engine (calculateCheckout is the only totals path)
prisma/          schema, migrations, seed (roles and permissions live in seed.ts)
scripts/         grant-admin, smoke suite, asset tools
```
