set -euo pipefail
# Fail-fast configuration gate (canonical copy). Inlined verbatim as the FIRST step of every
# workflow job that consumes configuration — before checkout, setup-node or pnpm — and kept in sync
# by tools/ci-guard. Prints key NAMES only, never values.
#   REQUIRED          space-separated keys that must be non-empty
#   CONDITIONAL_FLAG  optional: name of a variable; when its value is "true" ...
#   REQUIRED_IF_FLAG  ... these keys become required too
required="${REQUIRED:-}"
flag="${CONDITIONAL_FLAG:-}"
if [[ -n "$flag" && "${!flag:-false}" == "true" ]]; then
  required="$required ${REQUIRED_IF_FLAG:-}"
fi
missing=0
checked=0
for key in $required; do
  checked=$((checked + 1))
  if [[ -z "${!key:-}" ]]; then
    echo "::error title=Missing configuration::${key} is not set (GitHub Secret/Variable) — see docs/setup-secrets.md"
    missing=$((missing + 1))
  fi
done
if ((missing > 0)); then
  echo "::error::${missing} of ${checked} required configuration keys are missing. Aborting before any setup."
  exit 1
fi
echo "Configuration gate passed: ${checked} keys present."
