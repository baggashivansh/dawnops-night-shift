#!/usr/bin/env bash
# Write-scope verifier for supervised Tirion runs. Cursor-authored harness (not product code).
#
#   scope-check.sh snapshot <out-file>
#       Record sha256 of every tracked and untracked-but-not-ignored file.
#   scope-check.sh verify <snapshot-file> <allowed-path-regex>
#       Compare the current tree with the snapshot. Every added, modified or deleted path must match
#       the extended regex (matched against the repo-relative path). Prints a change list; exits 1 on
#       any path outside the allowlist. Ignored paths (node_modules, dist, ...) are not covered.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

hash_tree() {
  git ls-files -co --exclude-standard -z | while IFS= read -r -d '' f; do
    if [ -f "$f" ]; then printf '%s  %s\n' "$(shasum -a 256 < "$f" | cut -d' ' -f1)" "$f"; fi
  done | LC_ALL=C sort -k2
}

case "${1:-}" in
  snapshot)
    hash_tree > "${2:?out file}"
    echo "snapshot: $(wc -l < "$2" | tr -d ' ') files -> $2"
    ;;
  verify)
    SNAP="${2:?snapshot file}"; ALLOW="${3:?allowed regex}"
    NOW="$(mktemp)"; trap 'rm -f "$NOW"' EXIT
    hash_tree > "$NOW"
    # path<TAB>status lines
    CHANGES="$(join -t $'\t' -a1 -a2 -e MISSING -o 0,1.2,2.2 \
      <(awk '{h=$1; $1=""; sub(/^ +/,""); print $0 "\t" h}' "$SNAP" | LC_ALL=C sort -t$'\t' -k1,1) \
      <(awk '{h=$1; $1=""; sub(/^ +/,""); print $0 "\t" h}' "$NOW" | LC_ALL=C sort -t$'\t' -k1,1) \
      | awk -F'\t' '$2 != $3 { s = ($2=="MISSING") ? "ADDED" : (($3=="MISSING") ? "DELETED" : "MODIFIED"); print s "\t" $1 }')"
    if [ -z "$CHANGES" ]; then echo "no changes"; exit 0; fi
    VIOL=0
    while IFS=$'\t' read -r status path; do
      if printf '%s' "$path" | grep -Eq "$ALLOW"; then echo "ok        $status $path"; else echo "VIOLATION $status $path"; VIOL=$((VIOL+1)); fi
    done <<< "$CHANGES"
    echo "violations=$VIOL"
    [ "$VIOL" -eq 0 ]
    ;;
  *) echo "usage: $0 snapshot <out> | verify <snapshot> <allowed-regex>" >&2; exit 2 ;;
esac
