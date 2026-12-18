#!/usr/bin/env bash
# DawnOps >=6 h unattended evidence run. Cursor-authored evidence harness, NOT product code.
# Drives only the released CLI (`dawnops schedule`), reads durable state read-only, and records
# a bounded append-only timeline + 30-minute heartbeats. Never approves anything.
#
# Usage: harness.sh <repo> <evidence-dir> <scratch-dir>
set -u
REPO=$1; E=$2; S=$3
export PATH="/opt/homebrew/opt/node@22/bin:/opt/homebrew/bin:$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
mkdir -p "$E" "$S"; chmod 700 "$S"
TL="$E/timeline.jsonl"; HB="$E/heartbeat.jsonl"
REAL_OUT="$S/real-night-watch"; REPLAY_OUT="$S/replay-check"
# Defaults: heartbeat 30 min, interruption 1 h, real run 2 h, replay 5 h, end 6 h 05 m. Overrides exist only for a short smoke test.
HB_SEC=${HB_SEC:-1800}; INTERRUPT_AT=${INTERRUPT_AT:-3600}; REAL_AT=${REAL_AT:-7200}; REPLAY_AT=${REPLAY_AT:-18000}; END_AT=${END_AT:-21900}
MAIN_MODE=${MAIN_MODE:-real}

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
T0=$(date +%s)
el() { echo $(( $(date +%s) - T0 )); }
hhmm() { date -r $(( T0 + $1 + 59 )) +%H:%M; }           # local HH:MM, rounded up to the next minute
ev() { printf '{"utc":"%s","elapsedSec":%s,"event":"%s"%s}\n' "$(now)" "$(el)" "$1" "${2:-}" >> "$TL"; }

caffeinate -i -s -w $$ & CAF=$!                          # temporary idle-sleep assertion for this process only

ledger_state() { # <out-dir> -> compact JSON (read-only parse of the authoritative JSONL ledger)
  node -e '
    const fs=require("fs"),p=require("path"),crypto=require("crypto");
    const root=p.join(process.argv[1],"state","ledger");
    if(!fs.existsSync(root)){console.log(JSON.stringify({present:false}));process.exit(0);}
    const out=[];
    for(const id of fs.readdirSync(root)){
      const f=p.join(root,id,"events.jsonl"); if(!fs.existsSync(f)) continue;
      const buf=fs.readFileSync(f); const ev=buf.toString().trim().split("\n").filter(Boolean).map(l=>JSON.parse(l));
      out.push({runId:id,events:ev.length,last:ev.at(-1)?.type??null,humanApproved:ev.some(e=>e.type==="HUMAN_APPROVED"),
        ledgerSha256:crypto.createHash("sha256").update(buf).digest("hex")});
    }
    console.log(JSON.stringify({present:true,runs:out}));' "$1" 2>/dev/null || echo '{"present":"read_error"}'
}

heartbeat() {
  local ac batt disk load
  ac=$(pmset -g batt | head -1 | sed -E "s/.*'(.*)'.*/\1/")
  batt=$(pmset -g batt | sed -nE 's/.*\t([0-9]+%).*/\1/p' | head -1)
  disk=$(df -h "$HOME" | awk 'NR==2{print $4}')
  load=$(sysctl -n vm.loadavg | tr -d '{}' | awk '{print $1}')
  local alive=false; [ -n "${SPID:-}" ] && kill -0 "$SPID" 2>/dev/null && alive=true
  printf '{"utc":"%s","elapsedSec":%s,"power":"%s","battery":"%s","diskFree":"%s","load1":%s,"schedulerAlive":%s,"real":%s,"replay":%s}\n' \
    "$(now)" "$(el)" "$ac" "$batt" "$disk" "$load" "$alive" "$(ledger_state "$REAL_OUT")" "$(ledger_state "$REPLAY_OUT")" >> "$HB"
}

start_scheduler() { # <label>
  node "$REPO/src/cli/main.ts" schedule --at "$REAL_HHMM" --mode "$MAIN_MODE" --out "$REAL_OUT" > "$S/scheduler-$1.log" 2>&1 &
  SPID=$!
  ev SCHEDULER_STARTED ",\"label\":\"$1\",\"pid\":$SPID,\"at\":\"$REAL_HHMM\",\"mode\":\"$MAIN_MODE\""
}

REAL_HHMM=$(hhmm $REAL_AT); REPLAY_HHMM=$(hhmm $REPLAY_AT)
printf '{"schemaVersion":1,"startUtc":"%s","startEpoch":%s,"startSha":"%s","heartbeatSec":%s,"interruptAtSec":%s,"realAtLocal":"%s","replayAtLocal":"%s","endAtSec":%s,"target":"fixtures/checkout-regression (first-party, controlled)"}\n' \
  "$(now)" "$T0" "$(git -C "$REPO" rev-parse HEAD)" $HB_SEC $INTERRUPT_AT "$REAL_HHMM" "$REPLAY_HHMM" $END_AT > "$E/plan.json"
ev START ",\"caffeinatePid\":$CAF"
start_scheduler sched-1
heartbeat; NEXT_HB=$HB_SEC
INTERRUPTED=false; REAL_DONE=false; REPLAY_STARTED=false; REPLAY_DONE=false

while [ "$(el)" -lt $END_AT ]; do
  sleep 30
  if ! $INTERRUPTED && [ "$(el)" -ge $INTERRUPT_AT ]; then
    if kill -0 "$SPID" 2>/dev/null && [ ! -e "$REAL_OUT" ]; then
      ev CONTROLLED_INTERRUPTION ",\"boundary\":\"scheduler waiting; no run state exists yet\",\"signal\":\"SIGTERM\",\"pid\":$SPID"
      kill -TERM "$SPID"; wait "$SPID"; RC=$?
      ev SCHEDULER_TERMINATED ",\"exitCode\":$RC,\"realOutExists\":$([ -e "$REAL_OUT" ] && echo true || echo false)"
      REAL_HHMM=$(jq -r .realAtLocal "$E/plan.json")       # restart from the durable plan, not from memory
      start_scheduler sched-2-resumed
    else
      ev INTERRUPTION_SKIPPED ",\"reason\":\"scheduler not in safe waiting state\""
    fi
    INTERRUPTED=true
  fi
  if ! $REAL_DONE && ! kill -0 "$SPID" 2>/dev/null; then
    wait "$SPID"; RC=$?
    ev REAL_NIGHT_WATCH_FINISHED ",\"exitCode\":$RC,\"state\":$(ledger_state "$REAL_OUT")"
    REAL_DONE=true
  fi
  if ! $REPLAY_STARTED && [ "$(el)" -ge $(( REPLAY_AT - 600 )) ]; then
    node "$REPO/src/cli/main.ts" schedule --at "$REPLAY_HHMM" --mode replay --out "$REPLAY_OUT" > "$S/scheduler-replay.log" 2>&1 &
    RPID=$!; REPLAY_STARTED=true
    ev REPLAY_SCHEDULER_STARTED ",\"pid\":$RPID,\"at\":\"$REPLAY_HHMM\",\"mode\":\"replay\",\"label\":\"DETERMINISTIC REPLAY\""
  fi
  if $REPLAY_STARTED && ! $REPLAY_DONE && ! kill -0 "$RPID" 2>/dev/null; then
    wait "$RPID"; RC=$?
    ev REPLAY_FINISHED ",\"exitCode\":$RC,\"state\":$(ledger_state "$REPLAY_OUT")"
    REPLAY_DONE=true
  fi
  if [ "$(el)" -ge $NEXT_HB ]; then heartbeat; NEXT_HB=$(( NEXT_HB + HB_SEC )); fi
done

heartbeat
ev END ",\"durationSec\":$(el),\"real\":$(ledger_state "$REAL_OUT"),\"replay\":$(ledger_state "$REPLAY_OUT")"
kill "$CAF" 2>/dev/null
echo DONE
