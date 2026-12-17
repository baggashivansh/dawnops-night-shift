#!/usr/bin/env bash
# Credential-leak scan for spike outputs. Cursor-authored probe harness (not product code).
#
# Builds "needles" from the operator's real Tirion credential files and checks that none appear in
# the given scratch directory. Needle values are NEVER printed; only file names and match counts.
# Exit 0 = no leak found, 1 = leak found, 2 = could not run.
#
# Usage: leak-scan.sh <scratch_dir>
set -euo pipefail
umask 077
SCAN_DIR="${1:?scratch dir required}"
AUTH_DIR="$HOME/.tirion/auth"
[ -d "$AUTH_DIR" ] || { echo "no auth dir; cannot scan" >&2; exit 2; }

NEEDLES="$(mktemp)"
trap 'rm -f "$NEEDLES"' EXIT

# 1) every JSON string value >= 12 chars from credential JSON files, excluding plain URLs
find "$AUTH_DIR" -type f -name '*.json' -print0 | while IFS= read -r -d '' f; do
  jq -r '.. | strings | select(length >= 12) | select(test("^https?://") | not)' "$f" 2>/dev/null || true
done >> "$NEEDLES"
# 2) credential file identifiers embedded in file names
find "$AUTH_DIR" -type f -print0 | xargs -0 -n1 basename | grep -oE '[0-9A-F]{16,}' >> "$NEEDLES" || true
# 3) opaque single-line token files (e.g. service-client-token): whole content if short and single-line
find "$AUTH_DIR" -type f ! -name '*.json' ! -name '*.lock' -print0 | while IFS= read -r -d '' f; do
  if [ "$(wc -l < "$f")" -le 1 ] && [ "$(wc -c < "$f")" -ge 12 ] && [ "$(wc -c < "$f")" -le 4096 ]; then
    tr -d '\n' < "$f"; echo
  fi
done >> "$NEEDLES"

sort -u "$NEEDLES" | awk 'length($0) >= 12' > "$NEEDLES.u"
mv "$NEEDLES.u" "$NEEDLES"
COUNT="$(wc -l < "$NEEDLES" | tr -d ' ')"
echo "needles_loaded=$COUNT (values not printed)"
[ "$COUNT" -gt 0 ] || { echo "no needles; scan would be vacuous" >&2; exit 2; }

PATTERNS='eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}'

# Two classes of files:
#   EXPORTABLE  = anything that could become evidence (Omega outputs, session store, candidates). Must be clean.
#   WORKER      = Tirion's private state inside disposable worker HOMEs. Reported, never exported.
scan_class() { # $1=label ; stdin = NUL-separated file list ; prints findings, returns count via global
  local label="$1" count=0 file n
  while IFS= read -r -d '' file; do
    n="$(grep -c -F -f "$NEEDLES" "$file" 2>/dev/null || true)"
    if [ "${n:-0}" != "0" ]; then echo "$label NEEDLE-MATCH: $file matches=$n"; count=$((count + 1)); fi
    if grep -E -q "$PATTERNS" "$file" 2>/dev/null; then echo "$label PATTERN-MATCH: $file"; count=$((count + 1)); fi
  done
  CLASS_COUNT=$count
}

EXPORTABLE_LEAKS=0
scan_class EXPORTABLE < <(find "$SCAN_DIR" -type f -not -path '*/home-*' -print0)
EXPORTABLE_LEAKS=$CLASS_COUNT
scan_class WORKER-STATE < <(find "$SCAN_DIR" -type f -path '*/home-*' -not -path '*/home-*/.tirion/auth/*' -not -path '*/home-*/.tirion/config/*' -print0)
WORKER_FINDINGS=$CLASS_COUNT

e="$(find "$SCAN_DIR" -type f -not -path '*/home-*' | wc -l | tr -d ' ')"
w="$(find "$SCAN_DIR" -type f -path '*/home-*' -not -path '*/home-*/.tirion/auth/*' -not -path '*/home-*/.tirion/config/*' | wc -l | tr -d ' ')"
echo "exportable_files_scanned=$e exportable_leaks=$EXPORTABLE_LEAKS"
echo "worker_state_files_scanned=$w worker_state_findings=$WORKER_FINDINGS (informational; never exported)"
[ "$EXPORTABLE_LEAKS" -eq 0 ]
