#!/usr/bin/env bash
# Runs once, on first boot of an empty data volume.
#
# Two roles on purpose (D10, defence in depth):
#   clausewise_owner  - superuser that owns the schema and runs migrations.
#                       Superusers BYPASS row-level security.
#   clausewise_app    - what the Next.js app connects as at runtime. No
#                       superuser, no BYPASSRLS, so RLS policies apply to it.
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  CREATE EXTENSION IF NOT EXISTS vector;
  CREATE ROLE clausewise_app LOGIN PASSWORD '${APP_DB_PASSWORD}' NOSUPERUSER NOBYPASSRLS;
  GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO clausewise_app;
  GRANT USAGE ON SCHEMA public TO clausewise_app;
  -- Tables created later by migrations (as clausewise_owner) get these grants automatically.
  ALTER DEFAULT PRIVILEGES FOR ROLE ${POSTGRES_USER} IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO clausewise_app;
  ALTER DEFAULT PRIVILEGES FOR ROLE ${POSTGRES_USER} IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO clausewise_app;

  -- Separate database for self-hosted Langfuse (observability profile).
  CREATE DATABASE langfuse;
EOSQL
