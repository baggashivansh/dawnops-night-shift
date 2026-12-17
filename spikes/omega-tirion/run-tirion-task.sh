#!/usr/bin/env bash
# Run ONE Tirion task under Omega subagent supervision with a minimal disposable HOME.
# Cursor-authored harness (not product code). The task itself is executed by real Tirion.
#
# Usage: run-tirion-task.sh <task-file> <workdir> <scratch-dir> <label> [timeout-ms]
#   task-file : prompt text, delivered to Tirion on stdin (--prompt -)
#   workdir   : directory Tirion may write to (--cd, --access workspace)
#   scratch   : mode-0700 dir for the worker HOME and Omega outputs (outside the repo)
#   label     : short name used in output file names
set -euo pipefail
umask 077
TASK_FILE="${1:?task file}"; WORKDIR="${2:?workdir}"; SCRATCH="${3:?scratch}"; LABEL="${4:?label}"; TIMEOUT_MS="${5:-1800000}"
HOST_TIRION="$HOME/.tirion"
mkdir -p "$SCRATCH" && chmod 700 "$SCRATCH"
HOME_DIR="$SCRATCH/home-$LABEL"
OUT="$SCRATCH/out"; mkdir -p "$OUT"

# Tight minimal HOME: only the selected ChatGPT account credentials + user config are linked in.
mkdir -p "$HOME_DIR/.tirion/auth/accounts"; chmod 700 "$HOME_DIR" "$HOME_DIR/.tirion"
ln -sfn "$HOST_TIRION/auth/accounts/openai_codex" "$HOME_DIR/.tirion/auth/accounts/openai_codex"
ln -sfn "$HOST_TIRION/config" "$HOME_DIR/.tirion/config"

set +e
omega subagent run --command tirion \
  --arg --cd --arg "$WORKDIR" \
  --arg --access --arg workspace \
  --arg --prompt-permission-mode --arg fail-on-ask \
  --arg --shell-sandbox --arg required \
  --arg --format --arg result-json \
  --arg --prompt --arg - \
  --task-file "$TASK_FILE" \
  --cwd "$WORKDIR" \
  --env "HOME=$HOME_DIR" \
  --timeout-ms "$TIMEOUT_MS" \
  --store "$SCRATCH/subagent-sessions.json" --json \
  > "$OUT/$LABEL.omega.json" 2> "$OUT/$LABEL.omega.stderr"
rc=$?
set -e
echo "$rc" > "$OUT/$LABEL.omega.exit"
echo "omega_exit=$rc"
jq -c '{status, tirionExitCode:.result.exitCode, durationMs:.result.durationMs, timedOut:.result.timedOut}' "$OUT/$LABEL.omega.json"
exit "$rc"
