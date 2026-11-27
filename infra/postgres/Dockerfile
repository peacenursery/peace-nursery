# Production Postgres: the official image plus pgBackRest, which ships every WAL segment (at least once a minute,
# archive_timeout=60 in infra/docker-compose.server.yml) and nightly base backups to Cloudflare R2, encrypted.
# Restore to any second in the retention window: docs/DEPLOYMENT.md "Backups".
# Debian, not alpine: pgBackRest comes from the PGDG apt repo the image already uses (arm64 too).
FROM postgres:17-bookworm

RUN apt-get update \
 && apt-get install -y --no-install-recommends pgbackrest ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && install -d -o postgres -g postgres /var/spool/pgbackrest /var/log/pgbackrest

# Everything but the bucket, keys and passphrase (those come from the environment).
ENV PGBACKREST_STANZA=main \
    PGBACKREST_PG1_PATH=/var/lib/postgresql/data \
    PGBACKREST_REPO1_TYPE=s3 \
    PGBACKREST_REPO1_S3_REGION=auto \
    PGBACKREST_REPO1_S3_URI_STYLE=path \
    PGBACKREST_REPO1_CIPHER_TYPE=aes-256-cbc \
    PGBACKREST_REPO1_BUNDLE=y \
    PGBACKREST_REPO1_RETENTION_FULL=2 \
    PGBACKREST_COMPRESS_TYPE=zst \
    PGBACKREST_PROCESS_MAX=2 \
    PGBACKREST_START_FAST=y \
    PGBACKREST_ARCHIVE_ASYNC=y \
    PGBACKREST_SPOOL_PATH=/var/spool/pgbackrest \
    PGBACKREST_ARCHIVE_PUSH_QUEUE_MAX=4GiB \
    PGBACKREST_LOG_LEVEL_FILE=warn

COPY --chmod=755 pgbackrest-ensure /usr/local/bin/pgbackrest-ensure
