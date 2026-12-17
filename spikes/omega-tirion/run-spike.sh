#!/usr/bin/env bash
# M0 feasibility spike: can Omega supervise a Tirion worker, and does a minimal HOME keep
# ChatGPT-subscription auth working?
#
# AUTHORSHIP: written by the Cursor cockpit as a throwaway probe harness. It is NOT product code
# and NOT Tirion-authored. The *worker task* it runs is executed by real Tirion under Omega.
#
# SAFETY: scratch data lives under a mode-0700 temp dir outside the repo. Credential contents are
# never printed; they are only used as grep needles to prove they did not leak into outputs.
#
# Usage: spikes/omega-tirion/run-spike.sh [scratch_dir]
set -euo pipefail
umask 077

SCRATCH="${1:-$(mktemp -d /tmp/dawnops-spike.XXXXXX)}"
mkdir -p "$SCRATCH"
chmod 700 "$SCRATCH"
HOST_TIRION="$HOME/.tirion"
STORE="$SCRATCH/subagent-sessions.json"
OUT="$SCRATCH/out"
mkdir -p "$OUT"

EXPECTED_CONTENT="dawnops-m0-spike-ok"
TASK="Create a file named dawnops-spike.txt in the current directory whose entire content is exactly one line: ${EXPECTED_CONTENT} followed by a newline. Do not create, modify or delete any other file. Do not run any command other than what is needed to write that file. When finished, reply with the single word DONE."

make_candidate() { # $1=dir
  mkdir -p "$1"
  git -C "$1" init -q
  printf '# spike candidate\n' > "$1/README.md"
  git -C "$1" -c user.name=spike -c user.email=spike@example.invalid add README.md
  git -C "$1" -c user.name=spike -c user.email=spike@example.invalid commit -q -m "spike baseline"
}

make_home() { # $1=dir $2=variant (full|tight|empty)
  mkdir -p "$1/.tirion"
  chmod 700 "$1" "$1/.tirion"
  case "$2" in
    full)
      ln -s "$HOST_TIRION/auth" "$1/.tirion/auth"
      ln -s "$HOST_TIRION/config" "$1/.tirion/config"
      ;;
    tight)
      mkdir -p "$1/.tirion/auth/accounts"
      ln -s "$HOST_TIRION/auth/accounts/openai_codex" "$1/.tirion/auth/accounts/openai_codex"
      ln -s "$HOST_TIRION/config" "$1/.tirion/config"
      ;;
    empty) ;;
    *) echo "bad variant" >&2; exit 2 ;;
  esac
}

run_case() { # $1=name $2=home_variant
  local name="$1" variant="$2"
  local cand="$SCRATCH/cand-$name" home="$SCRATCH/home-$name"
  make_candidate "$cand"
  make_home "$home" "$variant"
  set +e
  omega subagent run --command tirion \
    --arg --cd --arg "$cand" \
    --arg --access --arg workspace \
    --arg --prompt-permission-mode --arg fail-on-ask \
    --arg --shell-sandbox --arg required \
    --arg --format --arg result-json \
    --arg --prompt --arg - \
    --task "$TASK" \
    --cwd "$cand" \
    --env "HOME=$home" \
    --timeout-ms 240000 \
    --store "$STORE" --json > "$OUT/$name.omega.json" 2> "$OUT/$name.omega.stderr"
  echo $? > "$OUT/$name.omega.exit"
  set -e
  if [ -f "$cand/dawnops-spike.txt" ]; then
    cp "$cand/dawnops-spike.txt" "$OUT/$name.artifact.txt"
  fi
  git -C "$cand" status --porcelain > "$OUT/$name.candidate-status.txt"
}

run_case ok-full-home full
run_case ok-tight-home tight
run_case fail-empty-home empty

# Failure-visibility control that needs no model: nonzero exit must surface as failed.
set +e
omega subagent run --command sh --arg -c --arg 'exit 3' --task noop --store "$STORE" --json \
  > "$OUT/control-exit3.omega.json" 2> "$OUT/control-exit3.omega.stderr"
echo $? > "$OUT/control-exit3.omega.exit"
set -e

echo "scratch=$SCRATCH"
