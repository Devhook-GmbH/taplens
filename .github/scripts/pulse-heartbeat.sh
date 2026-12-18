#!/usr/bin/env bash
# Pings a Devhook Pulse CRON monitor after a job succeeded (ADR-0057). A missed ping is what pages:
# call this as the LAST step, so any earlier failure skips it. Fails open: an unset URL is a notice,
# an unreachable Pulse a warning, and the job's own result stands.
#   HEARTBEAT_URL   the monitor's ingest URL (GitHub Secret: the URL is the credential)
#   HEARTBEAT_NAME  the secret's name, for the log
set -uo pipefail
name="${HEARTBEAT_NAME:-heartbeat}"
if [[ -z "${HEARTBEAT_URL:-}" ]]; then
  echo "::notice title=Pulse heartbeat::${name} not set: no heartbeat sent (docs/backup-restore.md)"
  exit 0
fi
if [[ "$HEARTBEAT_URL" != https://* ]]; then
  echo "::warning title=Pulse heartbeat::${name} must be an https URL: no heartbeat sent"
  exit 0
fi
# The URL goes to curl on stdin (-K -), never on the command line; the response body is discarded.
if printf 'url = "%s"\n' "$HEARTBEAT_URL" | curl -K - -fsS --max-time 15 --retry 3 -X POST -o /dev/null 2>/dev/null; then
  echo "Pulse heartbeat sent (${name})."
else
  echo "::warning title=Pulse heartbeat::${name}: Pulse unreachable or refused the ping; it will report this run as missed"
fi
exit 0
