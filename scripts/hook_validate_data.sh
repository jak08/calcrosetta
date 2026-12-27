#!/usr/bin/env bash
# CalcRosetta data & schema validation gate.
# - Checks `git status --porcelain data/ schemas/`.
# - Exits 0 immediately if no data/ or schemas/ files are modified or untracked.
# - Otherwise runs `python3 scripts/validate.py` and `python3 scripts/audit.py`.
# - Supports both direct CLI invocation (standard stdout + exit code) and
#   Antigravity `Stop` hook invocation (strict camelCase JSON on stdout).

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

STDIN_PAYLOAD=""
if [ ! -t 0 ]; then
  STDIN_PAYLOAD="$(python3 -c '
import os, select, sys
fd = sys.stdin.fileno()
chunks = []
while True:
    r, _, _ = select.select([fd], [], [], 0.05)
    if not r:
        break
    data = os.read(fd, 65536)
    if not data:
        break
    chunks.append(data)
sys.stdout.write(b"".join(chunks).decode("utf-8", errors="ignore"))
' 2>/dev/null || true)"
fi

IS_STOP_HOOK=0
if printf '%s' "$STDIN_PAYLOAD" | grep -q '"hookEventName"[[:space:]]*:[[:space:]]*"Stop"'; then
  IS_STOP_HOOK=1
fi

emit_stop_json() {
  local decision="$1"
  local reason="${2:-}"
  python3 -c '
import json, sys
decision, reason = sys.argv[1], sys.argv[2]
payload = {"decision": decision}
if reason:
    payload["reason"] = reason
print(json.dumps(payload))
' "$decision" "$reason"
}

if [ "$IS_STOP_HOOK" -eq 1 ]; then
  # Avoid repeating a forced continuation loop within the same turn.
  if printf '%s' "$STDIN_PAYLOAD" | grep -q '"continuationActive"[[:space:]]*:[[:space:]]*true'; then
    emit_stop_json "allow"
    exit 0
  fi
fi

CHANGED="$(git status --porcelain -- data/ schemas/ 2>/dev/null || true)"
if [ -z "$CHANGED" ]; then
  if [ "$IS_STOP_HOOK" -eq 1 ]; then
    emit_stop_json "allow"
  fi
  exit 0
fi

if [ "$IS_STOP_HOOK" -eq 1 ]; then
  VAL_OUT="$(python3 scripts/validate.py 2>&1)"
  VAL_RC=$?
  if [ "$VAL_RC" -ne 0 ]; then
    emit_stop_json "continue" "CalcRosetta data/schema validation failed (scripts/validate.py exited $VAL_RC). Fix the defects before finishing:\n$VAL_OUT"
    exit 0
  fi

  AUD_OUT="$(python3 scripts/audit.py 2>&1)"
  AUD_RC=$?
  if [ "$AUD_RC" -ne 0 ]; then
    emit_stop_json "continue" "CalcRosetta QA audit failed (scripts/audit.py exited $AUD_RC). Fix the defects before finishing:\n$AUD_OUT"
    exit 0
  fi

  emit_stop_json "allow"
  exit 0
fi

python3 scripts/validate.py || exit $?
python3 scripts/audit.py || exit $?
exit 0
