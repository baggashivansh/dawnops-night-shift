# DawnOps >=6-hour unattended evidence run

- **Start (UTC):** `2026-12-18T03:16:44Z`
- **End (UTC):** `2026-12-18T09:22:06Z`
- **Actual wall-clock duration:** `21922 s` (`6 h 05 m 22 s`)
- **Starting `main` SHA:** `8caf3b951c2791724952fc4c7714abe257a163b4`
- **Target:** `fixtures/checkout-regression` (controlled first-party fixture)
- **Tools:** Node `v22.24.0`, npm `10.9.9`, Omega `1.3.0`, Tirion `0.4.0.980+ed94bc524628` (ChatGPT Plus OAuth, unmodified)
- **Harness:** `harness.sh` (Cursor-authored evidence harness, not product code; drives only the released `dawnops schedule` CLI and reads the JSONL ledger read-only)

## What happened

1. **03:16:44Z** — Scheduled `REAL NIGHT WATCH` for `10:47` IST (`05:17Z`) via `dawnops schedule --at 10:47 --mode real`.
2. **04:16:52Z** — Controlled interruption: `SIGTERM` sent to waiting scheduler (`sched-1`, exit `143`, no run directory created). Resumed at **04:16:53Z** (`sched-2-resumed`) from durable `plan.json`.
3. **05:17:00Z – 05:36:40Z** — Real Night Watch (`night-watch-20261218051700`) ran: Omega `succeeded`, Tirion `completed / success` (`754797 ms`, `4` tool calls, `watchdogFired: false`, `sweptProcesses: 1`). Independent verification `pass` (regression `4/4`, suite `16/16`), quality gate `READY_FOR_REVIEW`, stopped at `AWAITING_REVIEW` (`humanApproved: false`).
4. **08:17:00Z – 08:17:29Z** — Scheduled `DETERMINISTIC REPLAY` check (`night-watch-20261218081700`, clearly labelled `replayed`) completed and stopped at `AWAITING_REVIEW` (`humanApproved: false`).
5. **09:22:06Z** — Final heartbeat and state check. Both ledgers unchanged (`db0a8c29…` and `b879f2ee…`), `humanApproved: false`. Canonical M4 run untouched.

## Notes

- **Heartbeats:** 14 records in `heartbeat.jsonl` at ~30-minute intervals. One interval was ~42 minutes (`04:46:56Z` -> `05:29:07Z`) during high host load while `implement` was running on battery power.
- **Power:** The host briefly ran on battery power at 4 heartbeats (05:29Z, 07:16Z, 08:47Z, 09:17Z) and returned to AC power; `caffeinate -i -s` kept the process awake without modifying macOS power settings.
- **Raw state:** Retained locally outside the repo in `~/.dawnops/longrun-20261218/`; only sanitized summaries are in this directory.
