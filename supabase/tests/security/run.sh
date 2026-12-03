#!/usr/bin/env bash
# Local RLS / privilege tests for the security migrations (LIGH-569).
#
#   supabase/tests/security/run.sh              # snapshot + migrations 030 and later (each applied twice), then the checks
#   supabase/tests/security/run.sh --baseline   # the checks against the untouched production snapshot
#
# Needs Docker. Uses a postgres:17 container (production runs 17) named
# $SECTEST_CONTAINER (default airschool-sectest), starting it if needed, and a
# fresh database per run: loads 00_supabase_stub.sql and the schema-only
# production snapshot, applies every migration numbered 030 or higher in order
# and runs the numbered check files (10_rls_matrix.sql, 60_..., in order; later
# files reuse the harness and fixtures of 10_rls_matrix.sql).
# Exits non-zero if any check fails or a check file stops with an error. Remove the container with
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
  MIGRATIONS=$(cd "$ROOT/supabase/migrations" && ls | grep -E '^0([3-9][0-9])_.*\.sql$' | sort)
  for pass in 1 2; do
    for m in $MIGRATIONS; do
      psql_in -d "$DB" --single-transaction -c "SET client_min_messages = warning" -f - < "$ROOT/supabase/migrations/$m"
    done
    echo "migrations applied (pass $pass): $(echo $MIGRATIONS | tr '\n' ' ')"
  done
fi

OUT=""
for t in "$DIR"/[1-9][0-9]_*.sql; do
  if ! RES=$(psql_in -d "$DB" < "$t" 2>&1); then
    echo "$RES" | grep -E '^(PASS|FAIL) ' || true
    echo "ERROR: $(basename "$t") stopped:"; echo "$RES" | grep -vE '^(PASS|FAIL) ' | tail -5
    exit 1
  fi
  OUT="$OUT$(printf '%s\n' "$RES" | grep -E '^(PASS|FAIL) ' || true)"$'\n'
done
OUT=$(printf '%s' "$OUT" | sed '/^$/d')
echo "$OUT"
PASSED=$(printf '%s\n' "$OUT" | grep -c '^PASS ' || true)
FAILED=$(printf '%s\n' "$OUT" | grep -c '^FAIL ' || true)
echo "----"
echo "passed: $PASSED  failed: $FAILED"
[ "$FAILED" -eq 0 ] && [ "$PASSED" -gt 0 ]
