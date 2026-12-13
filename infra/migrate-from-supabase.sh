#!/usr/bin/env bash
# One-off: copies every row from the old Supabase database into the new
# Postgres container. Run on the server after `docker compose up postgres`
# and `docker compose run --rm migrate`. It EMPTIES every table first (the
# migrations insert a few permission rows that the dump also carries).
#
#   OLD_URL='postgresql://postgres.<ref>:<pw>@aws-0-<region>.pooler.supabase.com:5432/postgres' \
#     infra/migrate-from-supabase.sh
#
# Data only (the schema comes from our migrations). Users keep their ids; a
# phone they signed in with on Supabase becomes their loginPhone. Passwords
# can't move (Supabase's hashes live in its auth schema): people sign in with
# a code, or "forgot password", once.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${OLD_URL:?set OLD_URL to the Supabase session-pooler URL (port 5432)}"
C="docker compose -f infra/docker-compose.yml -f infra/docker-compose.server.yml --env-file infra/.env"
set -a; . infra/.env; set +a
PSQL="$C exec -T postgres psql -v ON_ERROR_STOP=1 -U ${POSTGRES_USER:-peacenursery} -d ${POSTGRES_DB:-peacenursery}"

echo "== dumping public data from Supabase"
docker run --rm postgres:17-alpine pg_dump "$OLD_URL" -Fc --data-only --schema=public \
  --exclude-table=public._prisma_migrations --exclude-table='public."PhoneOtpIntercept"' > /tmp/pn-supabase.dump

echo "== emptying the new database's tables"
$PSQL -tAc "select 'truncate table ' || string_agg(format('%I.%I', schemaname, tablename), ', ') || ' cascade'
              from pg_tables where schemaname = 'public' and tablename <> '_prisma_migrations'" | $PSQL >/dev/null

echo "== restoring (triggers and foreign-key checks off during the load)"
$C exec -T postgres pg_restore --data-only --disable-triggers --no-owner \
  -U "${POSTGRES_USER:-peacenursery}" -d "${POSTGRES_DB:-peacenursery}" < /tmp/pn-supabase.dump

echo "== phone sign-ins"
docker run --rm postgres:17-alpine psql "$OLD_URL" -tAc \
  "select format('update \"User\" set \"loginPhone\" = %L where id = %L and \"loginPhone\" is null;', '+' || phone, id)
     from auth.users where phone ~ '^91[6-9][0-9]{9}$'" | $PSQL >/dev/null

rm -f /tmp/pn-supabase.dump
echo "done: $($PSQL -tAc 'select count(*) from "User"') users, $($PSQL -tAc 'select count(*) from "Order"') orders"
