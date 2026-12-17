# Run contract v1

`validateEvent(unknown)` checks one event without history. `applyEvent(null | RunState, unknown)` validates and advances one snapshot; null means no run. `replay(readonly unknown[])` is the same fold from null. No clock, I/O, randomness or implicit events. Snapshots are deeply frozen, with no mutable input aliases. Absent context is `null`.

## Envelope and event table

Exactly `schemaVersion: 1`, `eventId`, `runId`, `sequence` (integer ≥1), `type`, `timestamp` (valid calendar UTC `YYYY-MM-DDTHH:MM:SS.mmmZ`), `payload`. Maximum 8192 UTF-8 bytes of JSON.stringify(event). Only own enumerable data fields are accepted, with exact keys at every level. Integer fields must be JavaScript safe integers. No free text, logs, prompts or model output. Reject secret-shaped strings anywhere in the serialized event as `SECRET_SHAPED_VALUE` before type and field format checks. Unknown string type: `UNKNOWN_EVENT_TYPE`; other schema errors: `MALFORMED_EVENT`.

Validation rejects proxies at any depth as `MALFORMED_EVENT` without invoking their traps. `RunError.sequence` is `undefined` unless the input has an own `sequence` data field containing a positive safe integer, which is reported even if another field is malformed.

The following prefixes must not be immediately preceded by `[A-Za-z0-9]`:

- GitHub: `gh[pousr]_` followed by at least 30 `[A-Za-z0-9]` characters.
- `sk-` followed by at least 20 `[A-Za-z0-9_-]` characters.
- AWS: `AKIA` followed by at least 16 `[A-Z0-9]` characters.

The PEM marker `-----BEGIN` and JWT pattern `eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+` match without a left boundary.

| Field | Full match / constraint |
|---|---|
| eventId | `[A-Za-z0-9][A-Za-z0-9._:-]{0,127}` |
| runId | `[a-z0-9][a-z0-9-]{7,63}` |
| signal | exactly kind `[A-Za-z][A-Za-z0-9_-]{0,63}`, ref `[A-Za-z0-9._:/@#-]{1,200}` |
| reasonCode | `[A-Z][A-Z0-9_]{1,63}` |
| actor | `[A-Za-z0-9][A-Za-z0-9._@-]{0,63}` excluding system, dawnops, omega, tirion, machine, bot, auto, automation, workflow case-insensitively |
| candidateSha / digests | 40 or 64 / exactly 64 lowercase hex characters |
| attempt / maxAttempts | integer ≥1 / integer 1–5 |

All listed payload fields required. * marks the complete human-only set `HUMAN_EVENT_TYPES`.

| Type | Payload keys |
|---|---|
| RUN_CREATED | signal, maxAttempts |
| INVESTIGATION_STARTED | none |
| INVESTIGATION_COMPLETED, NO_ISSUE_FOUND | evidenceDigest |
| PLAN_CREATED | planDigest |
| IMPLEMENTATION_STARTED | attempt |
| IMPLEMENTATION_COMPLETED, VERIFICATION_STARTED | attempt, candidateSha |
| IMPLEMENTATION_FAILED | attempt, reasonCode |
| VERIFICATION_PASSED | attempt, candidateSha, evidenceDigest |
| VERIFICATION_FAILED | attempt, candidateSha, reasonCode |
| HUMAN_APPROVED* | actor, candidateSha, evidenceDigest |
| HUMAN_REJECTED* | actor, candidateSha, evidenceDigest, reasonCode |
| RUN_ESCALATED, RUN_BLOCKED, RUN_FAILED | reasonCode |
| RUN_RESUMED* | actor |
| RUN_CANCELLED* | actor, reasonCode |

## Transition table and invariants

Active = QUEUED, INVESTIGATING, PLANNED, IMPLEMENTING, VERIFYING. Nonterminal = active plus BLOCKED and AWAITING_REVIEW. All other states absorb every event. Unlisted edges and unmet guards give `ILLEGAL_TRANSITION`; binding errors on otherwise eligible edges give `CANDIDATE_MISMATCH`.

| From | Event | To / effect |
|---|---|---|
| absent | RUN_CREATED | QUEUED, copy signal and limit, zero attempts |
| QUEUED | INVESTIGATION_STARTED | INVESTIGATING, investigation in flight |
| INVESTIGATING in flight | INVESTIGATION_COMPLETED | INVESTIGATING, clear flight, mark complete |
| INVESTIGATING in flight | NO_ISSUE_FOUND | CLEAN |
| INVESTIGATING complete | PLAN_CREATED | PLANNED, store planDigest |
| PLANNED or IMPLEMENTING, idle without candidate | IMPLEMENTATION_STARTED | IMPLEMENTING, start exactly attemptsStarted + 1 within budget, count immediately |
| IMPLEMENTING, matching implementation in flight | IMPLEMENTATION_COMPLETED / IMPLEMENTATION_FAILED | IMPLEMENTING, end flight with candidate {attempt, sha} / none |
| IMPLEMENTING with candidate | VERIFICATION_STARTED | VERIFYING, bind attempt and SHA, start verification |
| VERIFYING in flight | VERIFICATION_FAILED | IMPLEMENTING, bind attempt and SHA, clear flight and candidate; no automatic retry |
| VERIFYING in flight | VERIFICATION_PASSED | AWAITING_REVIEW, bind attempt and SHA, end flight, record verified SHA and digest |
| AWAITING_REVIEW | HUMAN_APPROVED / HUMAN_REJECTED | SUCCEEDED / REJECTED, bind both verified fields, record decision kind, actor, SHA, digest and event time |
| active except QUEUED | RUN_ESCALATED | ESCALATED |
| active | RUN_FAILED | FAILED |
| active | RUN_BLOCKED | BLOCKED, save from and reasonCode, preserve step and context |
| BLOCKED | RUN_RESUMED | restore prior status and context, clear block; started is not completed |
| any nonterminal | RUN_CANCELLED | CANCELLED |

Terminal transitions end flight and store terminalReasonCode when supplied. Verification alone never succeeds. Rejection is final. Supervisor explicitly emits RUN_FAILED after exhausted retries.

## Replay and idempotency

Empty replay: `EMPTY_HISTORY`. Require 1 then contiguous increments (`SEQUENCE_VIOLATION`), same runId (`RUN_ID_MISMATCH`), unique eventId (`DUPLICATE_EVENT_ID`, checked against ordered eventIds). `RunError` carries code and offending sequence when known. Replaying identical history yields equal state; re-appending an event is **not** a no-op. Sequence, not timestamp, orders history.

The bounded reachability test checks incoming edges before memoizing serialized snapshots without lastSequence and eventIds: generated IDs are fresh and contiguous, so block/resume cycles have equivalent future lifecycle choices.

## Not guaranteed

No persistence, exactly-once effects, authentication, authorization, proof of verification, tamper protection or exhaustive secret detection. Trusted producers must enforce human provenance, operational budgets and external preconditions. The schema limit is not permission to exceed policy.

## Deviations from the contract

None. Attempt guard failures use `ILLEGAL_TRANSITION`; verification attempt mismatches use `CANDIDATE_MISMATCH`.
