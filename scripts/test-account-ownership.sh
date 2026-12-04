#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
db=$(docker run -d --rm --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine)
trap 'docker stop "$db" >/dev/null' EXIT
docker cp supabase "$db:/tmp/atlas-sql"
for i in {1..60}; do
  if docker exec "$db" grep -qx postgres /proc/1/comm && docker exec "$db" pg_isready -U postgres >/dev/null; then break; fi
  sleep 1
done
docker exec "$db" psql -U postgres -f /tmp/atlas-sql/tests/ownership.sql
