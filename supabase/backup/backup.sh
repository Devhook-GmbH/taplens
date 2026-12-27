#!/usr/bin/env bash
# Encrypted logical backups of the Supabase database (ADR-0057, runbook docs/backup-restore.md).
#
#   backup.sh dump    <dir>                  roles.sql, schema.sql, data.sql + manifest.json (plaintext)
#   backup.sh restore <dir> <postgres-url>   load data.sql into a database already migrated from
#                                            supabase/migrations, then compare row counts with the manifest
#   backup.sh seal    <dir> <file.age>       tar + age to BACKUP_AGE_RECIPIENT (public key) + .sha256
#   backup.sh upload  <file.age>             copy to BACKUP_S3_URI, verify the size, prune old backups
#   backup.sh open    <file.age> <identity> <dir>   check the .sha256, decrypt with the age identity, untar
#   backup.sh retention-check                GDPR watchdog: pg_cron purges ran, nothing past its window
#
# Restoring = migrations first (they own the schema, RLS, functions and pg_cron jobs), then data.sql.
# The dump only reads (pg_dump). Logs carry file names, sizes and row counts: never values or secrets.
#
# Environment:
#   DB_TARGET              `linked` = the project `supabase link` selected (CI); empty = the local stack
#   SUPABASE_WORKDIR       optional --workdir for the Supabase CLI
#   BACKUP_AGE_RECIPIENT   age public key (age1…); the private identity never reaches CI
#   BACKUP_S3_URI          s3://<bucket>/<prefix> (R2: AWS_ENDPOINT_URL_S3, AWS_ACCESS_KEY_ID, …)
#   BACKUP_RETENTION_DAYS  delete backups older than this (default 30) …
#   BACKUP_KEEP_MIN        … but always keep the newest N (default 7)
#   PSQL_IMAGE             psql client image used by `restore` (default: pinned postgres 17)
set -euo pipefail
umask 077

readonly PSQL_IMAGE_DEFAULT='postgres:17.12-alpine@sha256:cc4e2396139bef278ab10859a6c70354cdf388d845381a01ca0aadce12f104c0'
# Auth rows worthless after a restore and sensitive in a backup: sign-in sessions, refresh tokens,
# one-time codes, MFA challenges and the auth audit log. Data minimisation: no live credentials.
# (pg_cron jobs are outside the dumped schemas: the migrations schedule them again.)
# Derived tables are left out too: the migrations seed them and pg_cron recomputes them, so restoring
# them would collide with the seeded rows (ops_metric_values, ADR-0065: rebuilt every 5 minutes).
readonly DERIVED_TABLE='ops_metric_values'
readonly DATA_EXCLUDE="auth.sessions,auth.refresh_tokens,auth.mfa_amr_claims,auth.flow_state,auth.one_time_tokens,auth.mfa_challenges,auth.webauthn_challenges,auth.saml_relay_states,auth.oauth_client_states,auth.oauth_authorizations,auth.audit_log_entries,public.$DERIVED_TABLE"
# Exact row count of every table the data dump restores (public + auth.users), checked after a restore.
readonly COUNT_SQL="select n.nspname || '.' || c.relname as name,
  (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint as rows
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r' and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname = 'users'))
  and not (n.nspname = 'public' and c.relname = '$DERIVED_TABLE')
order by 1"
readonly NAME_PATTERN='^taplens-db-[0-9]{8}T[0-9]{6}Z\.tar\.age$'

die() {
  echo "::error title=Database backup::$*" >&2
  exit 1
}
log() { echo "backup: $*"; }

supabase_cli() {
  local args=("$@")
  [[ -n "${SUPABASE_WORKDIR:-}" ]] && args+=(--workdir "$SUPABASE_WORKDIR")
  case "${DB_TARGET:-}" in
    linked) args+=(--remote) ;;
    '') ;;
    *) die "DB_TARGET must be 'linked' or empty (local stack)" ;;
  esac
  "${SUPABASE_BIN:-supabase}" "${args[@]}"
}

# Read-only query → JSON array of row objects. The CLI prints a bare array (3.x); a {"rows": […]}
# envelope is accepted too, so a CLI bump cannot silently break the dump or the GDPR watchdog.
query_rows() {
  supabase_cli db query --read-only --output-format json "$@" |
    jq -c 'if type == "array" then . elif type == "object" and (.rows | type) == "array" then .rows
      else error("unexpected db query output") end'
}

# Rows per table IN the dump (COPY text format: one line per row, `\.` ends a table), for the tables
# COUNT_SQL counts after a restore. Read from the file, not the live database: rows inserted after the
# pg_dump snapshot must not fail the restore check. JSON object {"schema.table": rows}.
dump_counts() {
  awk '
    /^COPY "[^"]+"\."[^"]+" / { name = $2; gsub(/"/, "", name); rows = 0; inside = 1; next }
    inside && $0 == "\\." { print name "\t" rows; inside = 0; next }
    inside { rows++ }
  ' "$1" | jq -Rn '[inputs | split("\t") | select(.[0] | startswith("public.") or . == "auth.users")
    | {key: .[0], value: (.[1] | tonumber)}] | from_entries'
}

cmd_dump() {
  local dir=${1:?dump <dir>}
  mkdir -p "$dir"
  supabase_cli db dump --role-only -f "$dir/roles.sql"
  supabase_cli db dump -f "$dir/schema.sql"
  # Data of our schema and of Supabase Auth only: platform schemas (storage, …) hold nothing of ours
  # and are not writable by the restoring role. Using Storage one day means adding it here.
  supabase_cli db dump --data-only --use-copy -s public,auth -x "$DATA_EXCLUDE" -f "$dir/data.sql"
  # The consent records are only verifiable with this key (never rotated, ADR-0027): a dump
  # without it would restore every subscription as unprovable.
  grep -q '^COPY "public"."update_hash_key"' "$dir/data.sql" || die "data.sql has no update_hash_key"
  grep -q 'CREATE TABLE' "$dir/schema.sql" || die "schema.sql has no tables"

  local counts migration
  counts=$(dump_counts "$dir/data.sql") || die "row counts unavailable"
  jq -e 'has("public.update_hash_key") and has("auth.users")' >/dev/null <<<"$counts" || die "data.sql is missing tables"
  migration=$(query_rows 'select max(version) as version from supabase_migrations.schema_migrations' |
    jq -er '.[0].version') || die "migration version unavailable"
  jq -n --arg created "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --arg migration "$migration" \
    --arg commit "${GITHUB_SHA:-$(git rev-parse HEAD 2>/dev/null || echo unknown)}" \
    --argjson counts "$counts" \
    --arg cli "$("${SUPABASE_BIN:-supabase}" --version 2>/dev/null | head -n 1)" \
    '{format: 1, created: $created, lastMigration: $migration, commit: $commit, supabaseCli: $cli, rows: $counts}' \
    >"$dir/manifest.json"
  log "dump ok: $(wc -c <"$dir/data.sql") B data, last migration $migration, $(jq -r '[.rows[]] | add' "$dir/manifest.json") rows"
}

psql_run() { # psql_run <url> [psql args…] — stdin is the script
  local url=$1
  shift
  docker run --rm -i --network host -e PGURL="$url" "${PSQL_IMAGE:-$PSQL_IMAGE_DEFAULT}" \
    sh -c 'exec psql "$PGURL" "$@"' psql -X -q -v ON_ERROR_STOP=1 "$@"
}

cmd_restore() {
  local dir=${1:?restore <dir> <postgres-url>} url=${2:?restore <dir> <postgres-url>}
  [[ -f "$dir/data.sql" && -f "$dir/manifest.json" ]] || die "$dir has no data.sql/manifest.json"
  # One transaction: the key seeded by the migrations makes way for the backed-up one, then every
  # row comes back with triggers off (data.sql sets session_replication_role = replica itself).
  { echo 'delete from public.update_hash_key;'; cat "$dir/data.sql"; } | psql_run "$url" --single-transaction >/dev/null
  local expected actual
  expected=$(jq -cS '.rows' "$dir/manifest.json")
  actual=$(psql_run "$url" -At -c "select coalesce(json_object_agg(name, rows), '{}') from ($COUNT_SQL) t" </dev/null | jq -cS .)
  if [[ "$expected" != "$actual" ]]; then
    echo "expected: $expected" >&2
    echo "restored: $actual" >&2
    die "row counts after restore differ from the manifest"
  fi
  log "restore ok: row counts match the manifest ($(jq -r '[.[]] | add' <<<"$actual") rows)"
}

cmd_seal() {
  local dir=${1:?seal <dir> <file.age>} out=${2:?seal <dir> <file.age>}
  [[ "${BACKUP_AGE_RECIPIENT:-}" =~ ^age1[0-9a-z]{58}$ ]] || die "BACKUP_AGE_RECIPIENT is not an age public key"
  [[ "$(basename "$out")" =~ $NAME_PATTERN ]] || die "archive name must match $NAME_PATTERN"
  tar -C "$dir" -cf - manifest.json roles.sql schema.sql data.sql | gzip -9 | age -r "$BACKUP_AGE_RECIPIENT" -o "$out"
  (cd "$(dirname "$out")" && sha256sum "$(basename "$out")" >"$(basename "$out").sha256")
  log "sealed $(basename "$out"): $(wc -c <"$out") B"
}

cmd_open() {
  local file=${1:?open <file.age> <identity> <dir>} identity=${2:?open <file.age> <identity> <dir>} dir=${3:?open <file.age> <identity> <dir>}
  if [[ -f "$file.sha256" ]]; then
    (cd "$(dirname "$file")" && sha256sum --check --strict --quiet "$(basename "$file").sha256") || die "checksum mismatch"
  fi
  mkdir -p "$dir"
  age -d -i "$identity" "$file" | gzip -dc | tar -C "$dir" -xf -
  log "opened into $dir: $(jq -c '{created, lastMigration, commit}' "$dir/manifest.json")"
}

# Keys to delete: older than the retention window, never one of the newest BACKUP_KEEP_MIN.
# stdin: one object key per line; $1: cutoff as YYYYMMDDTHHMMSSZ.
prune_candidates() {
  local cutoff=$1 keep=${BACKUP_KEEP_MIN:-7}
  grep -E '/taplens-db-[0-9]{8}T[0-9]{6}Z\.tar\.age$' | sort -r | tail -n "+$((keep + 1))" |
    while IFS= read -r key; do
      local stamp=${key##*/taplens-db-}
      stamp=${stamp%.tar.age}
      [[ "$stamp" < "$cutoff" ]] && echo "$key"
    done
  return 0
}

cmd_upload() {
  local file=${1:?upload <file.age>}
  [[ "${BACKUP_S3_URI:-}" =~ ^s3://[a-z0-9][a-z0-9.-]+/[A-Za-z0-9._/-]+[^/]$ ]] || die "BACKUP_S3_URI must be s3://<bucket>/<prefix>"
  [[ "$(basename "$file")" =~ $NAME_PATTERN ]] || die "unexpected archive name"
  local bucket=${BACKUP_S3_URI#s3://}
  local prefix=${bucket#*/}
  bucket=${bucket%%/*}
  local key
  key="$prefix/$(basename "$file")"

  aws s3 cp --only-show-errors "$file.sha256" "s3://$bucket/$key.sha256"
  aws s3 cp --only-show-errors "$file" "s3://$bucket/$key"
  local remote_size
  remote_size=$(aws s3api head-object --bucket "$bucket" --key "$key" --query ContentLength --output text)
  [[ "$remote_size" == "$(wc -c <"$file" | tr -d ' ')" ]] || die "uploaded size differs from the local archive"
  log "uploaded $key ($remote_size B)"

  local days=${BACKUP_RETENTION_DAYS:-30} cutoff
  if ! [[ "$days" =~ ^[0-9]+$ ]] || ((days < 1)); then die "BACKUP_RETENTION_DAYS must be a positive integer"; fi
  cutoff=$(date -u -d "-$days days" +%Y%m%dT%H%M%SZ)
  local listing
  listing=$(aws s3api list-objects-v2 --bucket "$bucket" --prefix "$prefix/" --query 'Contents[].Key' --output json)
  local -a old=()
  mapfile -t old < <(jq -r '.[]?' <<<"$listing" | prune_candidates "$cutoff")
  local k
  for k in "${old[@]}"; do
    aws s3 rm --only-show-errors "s3://$bucket/$k"
    aws s3 rm --only-show-errors "s3://$bucket/$k.sha256"
  done
  log "retention: ${#old[@]} backup(s) older than $days days deleted, newest ${BACKUP_KEEP_MIN:-7} always kept"
}

cmd_retention_check() {
  local sql result
  sql="$(dirname "${BASH_SOURCE[0]}")/retention-check.sql"
  result=$(query_rows -f "$sql") || die "retention query failed"
  local report
  report=$(jq -r '.[] | "\(if .ok then "ok  " else "FAIL" end)  \(.check_name): \(.detail)"' <<<"$result")
  echo "$report"
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
    { echo '### GDPR retention (pg_cron purges)'; echo '```'; echo "$report"; echo '```'; } >>"$GITHUB_STEP_SUMMARY"
  fi
  # 4 jobs + 5 tables: fewer rows means the query itself drifted from the migrations.
  jq -e 'length == 9 and all(.ok == true)' >/dev/null <<<"$result" ||
    die "retention check failed: a purge job did not run or data is kept past its window"
  log "retention ok: every purge job succeeded in the last 26 h, nothing past its window"
}

main() {
  local cmd=${1:-}
  shift || true
  case "$cmd" in
    dump) cmd_dump "$@" ;;
    restore) cmd_restore "$@" ;;
    seal) cmd_seal "$@" ;;
    open) cmd_open "$@" ;;
    upload) cmd_upload "$@" ;;
    retention-check) cmd_retention_check ;;
    prune-candidates) prune_candidates "$@" ;; # exposed for the unit test
    *) die "usage: backup.sh dump|restore|seal|upload|open|retention-check …" ;;
  esac
}

main "$@"
