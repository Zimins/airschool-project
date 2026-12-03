#!/usr/bin/env bash
# Local RLS / privilege tests for the security migrations (LIGH-569).
#
#   supabase/tests/security/run.sh              # snapshot + 030-032 (each applied twice), then the matrix
#   supabase/tests/security/run.sh --baseline   # the matrix against the untouched production snapshot
#
# Needs Docker. Uses a postgres:17 container (production runs 17) named
# $SECTEST_CONTAINER (default airschool-sectest), starting it if needed, and a
# fresh database per run: loads 00_supabase_stub.sql and the schema-only
# production snapshot, applies the migrations and runs 10_rls_matrix.sql.
# Exits non-zero if any check fails. Remove the container with
# `docker rm -f airschool-sectest` when done.
set -euo pipefail

DIR=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$DIR/../../.." && pwd)
CONTAINER="${SECTEST_CONTAINER:-airschool-sectest}"
DB="sectest_$$"
MODE="${1:-}"

if [ -z "$(docker ps -q --filter "name=^${CONTAINER}$")" ]; then
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  docker run -d --name "$CONTAINER" -e POSTGRES_PASSWORD=postgres postgres:17-alpine >/dev/null
fi
for _ in $(seq 1 60); do
  docker exec "$CONTAINER" psql -U postgres -d postgres -Atqc 'SELECT 1' >/dev/null 2>&1 && break
  sleep 1
done

psql_in() { docker exec -i "$CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 -q -X "$@"; }
psql_in -d postgres -c "CREATE DATABASE $DB"
trap 'psql_in -d postgres -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)" >/dev/null 2>&1 || true' EXIT

psql_in -d "$DB" < "$DIR/00_supabase_stub.sql"
psql_in -d "$DB" < "$(ls "$DIR"/01_prod_baseline_*.sql | tail -1)"

if [ "$MODE" != "--baseline" ]; then
  for pass in 1 2; do
    for m in 030_security_rls_hardening 031_storage_policies 032_drop_legacy_auth_artifacts; do
      psql_in -d "$DB" --single-transaction -c "SET client_min_messages = warning" -f - < "$ROOT/supabase/migrations/$m.sql"
    done
    echo "migrations 030-032 applied (pass $pass)"
  done
fi

OUT=$(psql_in -d "$DB" < "$DIR/10_rls_matrix.sql" | grep -E '^(PASS|FAIL) ' || true)
echo "$OUT"
PASSED=$(printf '%s\n' "$OUT" | grep -c '^PASS ' || true)
FAILED=$(printf '%s\n' "$OUT" | grep -c '^FAIL ' || true)
echo "----"
echo "passed: $PASSED  failed: $FAILED"
[ "$FAILED" -eq 0 ] && [ "$PASSED" -gt 0 ]
