#!/bin/sh
# Secret scanning wrapper used by git hooks. CI runs the same gitleaks config.
#   --staged : scan only staged changes (pre-commit)
#   default  : scan commits not yet pushed (pre-push)
set -eu

if ! command -v gitleaks >/dev/null 2>&1; then
  echo "✖ gitleaks is required (secret scanning is a blocking gate)." >&2
  echo "  Install: https://github.com/gitleaks/gitleaks#installing (brew install gitleaks / go install / release binary)" >&2
  exit 1
fi

CONFIG="$(git rev-parse --show-toplevel)/.gitleaks.toml"

if [ "${1:-}" = "--staged" ]; then
  exec gitleaks git --pre-commit --staged --redact --no-banner --config "$CONFIG"
fi

# Commits that are not on any remote yet; fall back to full history on a fresh repo.
if git rev-parse --verify --quiet '@{upstream}' >/dev/null; then
  RANGE="@{upstream}..HEAD"
else
  RANGE=""
fi
if [ -n "$RANGE" ]; then
  exec gitleaks git --redact --no-banner --config "$CONFIG" --log-opts="$RANGE"
fi
exec gitleaks git --redact --no-banner --config "$CONFIG"
