# ARCHITECTURE.md — DawnOps

Status: **design document, partially implemented.** Anything not marked IMPLEMENTED below is a plan, not a capability. The implementation status table at the end is the source of truth; `progress.md` records the evidence.

Related documents: `README.md` (overview), `SECURITY.md` (mandatory controls), `FLOW.md` (job-level execution/evidence contract), `AGENTS.md` (who may do what), `progress.md` (journal).

## 1. Purpose and non-goals

DawnOps is an autonomous night shift for software teams: it supervises bounded overnight engineering work, delegates repairs to a coding worker, independently verifies the result, and prepares auditable evidence for human review.

It is **not** a general AI coding assistant, a CI replacement, or a deploy tool. It never merges, deploys, or mutates production. It does not trust model output: models investigate and propose; ordinary software enforces policy and decides.

First (and currently only) workflow: **Regression Night Watch** — a reproducible regression on a synthetic fixture is investigated, minimally repaired, verified, and handed to a human. Tech Debt Night Crew (Sonar findings) and PR Babysitter (failing PR checks) are deferred until this slice works end to end.

## 2. Division of labour

| Concern | Owner | Notes |
|---|---|---|
| Scheduling, checkpoints, resume, worker supervision, role handoffs | **Omega** (`@future-agi/omega-*` 1.3.0, CLI 1.3.0) | No Omega paid LLM. Omega runs workflow steps and supervises the Tirion process. |
| Writing code / producing the repair patch | **Tirion** (0.4.0.980, ChatGPT subscription) | The only component that edits candidate source. Treated as an untrusted producer. |
| Policy, authorization, budgets, state transitions, diff gating, test execution, evidence | **DawnOps deterministic code** | Enforced in code, never by prompt. |
| Quality/security gate (additional, later) | **SonarQube Cloud / Tirion Vortex** | Exact-SHA binding; fail closed. Must not block core-slice development (M0–M3). |
| Final acceptance | **Human** | `SUCCEEDED` requires a recorded human approval. |

Tool-attribution rule: evidence records which tool actually produced each change. Cursor is the development cockpit; it must never be represented as Tirion output.

## 3. Pipeline (conceptual model)

```
Regression signal
  → DawnOps run (durable record, unique ID, lease)
  → Omega supervisor (workflow + checkpoints)
  → Deterministic investigation (baseline vs candidate, trusted tests)
  → Plan / policy (eligibility, allowed paths, budget reservation)
  → Tirion repair worker (disposable HOME, candidate worktree)
  → Candidate patch
  → Patch policy gate (paths, size, test/CI/lockfile tamper, symlinks)
  → Independent verification (same failing test, full suite — run by DawnOps, not Tirion)
  → [later] Sonar/Vortex exact-SHA quality + security gate
  → Evidence bundle (hashed, redacted)
  → AWAITING_REVIEW
  → Human decision → SUCCEEDED | REJECTED
```

Trust boundaries: operator config → DawnOps control plane → Omega workflow → **isolated** Tirion/candidate execution → **independent** verifier → evidence/report. Repo content, issues, logs, tool output and model patches are untrusted data.

## 4. Run lifecycle (state machine)

States: `QUEUED`, `INVESTIGATING`, `PLANNED`, `IMPLEMENTING`, `VERIFYING`, `AWAITING_REVIEW`, `SUCCEEDED`, plus `CLEAN`, `ESCALATED`, `BLOCKED`, `FAILED`, `REJECTED`, `CANCELLED`.

| From | To | Guard (checked in code) |
|---|---|---|
| QUEUED | INVESTIGATING | Config valid; authorization, budgets, clock, lease ok |
| INVESTIGATING | PLANNED | Baseline green; candidate failure reproduced with trusted test |
| INVESTIGATING | CLEAN | All selected scenarios pass (means only *tested* scenarios passed) |
| INVESTIGATING | ESCALATED | Ambiguous, unreproducible, or out-of-policy |
| PLANNED | IMPLEMENTING | Eligible; allowed paths fixed; budget reserved; checkpoint written *before* dispatch |
| IMPLEMENTING | VERIFYING | Tirion exited 0 **and** patch passed the patch policy gate |
| IMPLEMENTING | IMPLEMENTING | Bounded retry (max attempts in SECURITY.md); each attempt has its own ID |
| IMPLEMENTING | ESCALATED | Policy violation or high-risk change (never retried) |
| VERIFYING | AWAITING_REVIEW | Same trusted test passes, full suite passes, diff policy passes, (when enabled) quality gate passes |
| VERIFYING | IMPLEMENTING | Verification failed and retry budget remains |
| VERIFYING | FAILED | Verification failed and budget exhausted |
| AWAITING_REVIEW | SUCCEEDED | **Explicit recorded human approval** |
| AWAITING_REVIEW | REJECTED | Explicit recorded human rejection |
| any non-terminal | BLOCKED | Required tooling/auth/quota/verification unavailable — fail closed; resumable only by an explicit operator action after preconditions are re-verified |
| any non-terminal | FAILED | Internal error, corrupt ledger/checkpoint (never reset to empty) |
| any non-terminal | CANCELLED | Operator request |

Terminal: `CLEAN`, `SUCCEEDED`, `REJECTED`, `ESCALATED`, `FAILED`, `CANCELLED` (`BLOCKED` halts and is resumed or abandoned by the operator).

**Semantics that must never be blurred:**
- `AWAITING_REVIEW` = DawnOps believes the candidate is safe *based on deterministic verification*.
- `SUCCEEDED` = a human accepted the verified result. There is no code path from verification to `SUCCEEDED` without a human-approval record.
- A model's or Tirion's self-report is never a verification result.

Mapping from the job-level states in `FLOW.md`: ADMITTED/BASELINING→QUEUED; INVESTIGATING/REPRODUCED→INVESTIGATING; REPAIR_PENDING→PLANNED; REPAIR_RUNNING/RETRY_WAIT/PATCH_READY→IMPLEMENTING; VERIFYING/QUALITY_PENDING/VERIFIED→VERIFYING; LOCAL_READY/DELIVERY_PENDING→AWAITING_REVIEW. The exact transition table will be encoded as data plus an exhaustive unit test in M1.

## 5. Components (planned layout)

```
src/
  cli/          command parsing (doctor, later: start/status/resume/report/approve)
  doctor/       capability probes (IMPLEMENTED in M0)
  run/          run record, state machine, transition guards
  workflow/     Omega workflow definition, checkpoint saver, supervision
  agents/       role adapters (investigator, repair dispatcher, verifier, reporter)
  tirion/       worker launcher (disposable HOME, fixed argv, receipts)
  policy/       authorization, patch policy, budgets, rate limits
  verify/       trusted test runner, quality gate adapters
  evidence/     event log, artifact hashing, redaction, bundles
  report/       deterministic static report (HTML/Markdown/JSON)
  storage/      durable ledger (SQLite/files), single-writer lease
test/ {unit,integration,e2e,security,recovery}
fixtures/       synthetic baseline/candidate targets (original, labelled seeded defects)
evidence/       sanitized, committed evidence only
spikes/         throwaway feasibility probes (not product code)
```

Only `doctor` exists after M0. Do not infer implemented modules from this list.

## 6. Durability and idempotency

- Omega checkpoints (write-through saver; temp file + atomic rename) mark logical progress between supersteps. A step in flight when the process dies **re-runs** on resume (verified behaviour per Omega recipe 39; to be confirmed in M0 spike), so every external effect must be idempotent or reconciled.
- DawnOps keeps its own append-only event/effect ledger: `INTENT` (+ budget reservation) → reconcile/execute → `RECEIPT` → advance checkpoint. Checkpoint position alone never proves an effect happened.
- Single-writer lease with fencing; startup validates checkpoint/ledger consistency; corruption stops the run.
- We do **not** claim exactly-once execution. We claim no duplicated completed logical work and no duplicated visible effects *under the tested crash matrix* (see FLOW.md §E).

## 7. Isolation model

- One Tirion worker at a time, run through Omega subagent supervision with a fixed executable/argv (no model-provided command strings).
- Disposable worker `HOME` outside the candidate tree; only `~/.tirion/auth` and `~/.tirion/config` are symlinked in. Environment is minimal (`inheritEnv: false` equivalent); no host `$HOME`, SSH keys, cloud credentials, or tokens are passed.
- Candidate workspace is a disposable checkout; trusted tests and manifest live outside the candidate's writable area.
- Tirion flags for repair runs: `--cd <candidate>`, `--access workspace`, `--prompt-permission-mode fail-on-ask`, `--shell-sandbox required` (fail closed if unavailable), network denied unless explicitly allow-listed.
- M0 spike findings (verified, see `progress.md` / `evidence/m0/`):
  - `omega subagent run` passes the **host `HOME` by default**; the worker HOME must be forced with `--env HOME=<disposable>`. Never rely on the default.
  - The **tight** HOME variant (only `~/.tirion/auth/accounts/openai_codex` and `~/.tirion/config` symlinked) keeps ChatGPT auth working and avoids exposing `auth/service-client-token`. An empty HOME fails closed (`no provider is configured`, exit 1).
  - The Omega CLI has no `confineShell` option; process confinement today comes from Tirion `--shell-sandbox required` (observed `sandbox_degraded: false`). SDK-level `confineShell` is UNVERIFIED.
  - Tirion copies its effective config, including the credential *selector ID* (not the token), into session state inside the worker HOME. Worker HOMEs are sensitive: delete after use, never export.
  - Omega `resume` re-runs the step that was in flight at SIGKILL, so every effect needs an idempotency key. Omega's optional *tool journal* may refuse unsafe re-runs; evaluating it is an M1 task.

## 8. Evidence model

Each run has a directory (private raw data outside the repo; sanitized export under `evidence/runs/<runId>/`):
`run.json` (config digest, SHAs, versions), `events.jsonl` (monotonic, UTC, state transitions, actor, exit codes), `investigation/`, `tirion/` (invocation receipt, patch, redacted transcript digest), `verification/` (commands, exit codes, outputs), `decision.json` (policy outcome, human decision), `bundle.sha256`. Hashes detect accidental alteration; they are not tamper-proof without external anchoring.

## 9. Observability

Structured, redacted JSON logging with run/job/attempt IDs; every state transition is an event; every external process records argv (secret-free), exit code, duration. A static morning report is rebuilt deterministically from evidence. A live dashboard is explicitly out of scope until the core slice works.

## 10. Implementation status (truth table)

| Capability | Status |
|---|---|
| Doctor/preflight (capability report, no secrets) | IMPLEMENTED in M0 (`npm run doctor`); evidence in `evidence/m0/verification/` |
| Omega→Tirion supervised invocation (minimal HOME, fail-closed) | Spike PASSED in M0 (`evidence/m0/omega-tirion-spike/`); not product code |
| Omega checkpoint/resume after SIGKILL | Spike PASSED in M0 (`evidence/m0/omega-resume-spike/`); in-flight step re-runs; not product code |
| Run record + state machine + durable JSONL ledger | IMPLEMENTED in M1 (`src/run/`, `src/ledger/`); evidence `evidence/m1/`; ledger is authoritative, state derived by replay, `SUCCEEDED` requires a human approval event bound to candidate SHA + evidence digest; not tamper-evident, approver not authenticated |
| Stub Omega workflow + crash recovery (no Tirion) | IMPLEMENTED in M1 (`src/workflow/`); SIGKILL at 5 boundaries vs uninterrupted golden run; deterministic stubs only |
| Independent verifier + full trusted suite + verification evidence bound to the candidate + morning-summary data contract | IMPLEMENTED in M4 (`src/verify/`, `src/summary/`); checks run on a frozen private copy with empty env, before/after integrity re-hash, `VERIFICATION_PASSED` -> `AWAITING_REVIEW`; evidence `evidence/m4/`; check pins now come from a committed manifest (M5); ledger not tamper-evident; first-party/demo candidates only |
| Bounded repair worker + patch policy gate + candidate identity | IMPLEMENTED in M3 (`src/repair/`); real Omega -> Tirion worker in a disposable candidate copy, deterministic diff inspection, digest-bound candidate, run stops at `VERIFYING`; evidence `evidence/m3/`; NOT independently verified; first-party/demo targets only; worker network not denied |
| Deterministic investigator + synthetic fixture | IMPLEMENTED in M2 (`src/investigator/`, `fixtures/checkout-regression/`); trusted check in a bounded child, ISSUE/CLEAN/BLOCKED, digest-only ledger facts; evidence `evidence/m2/`; plan is a stub, no repair; network egress of the check not denied |
| Hardened approval + trusted-check manifest + quality-gate model + static Morning Report | IMPLEMENTED in M5 (`src/workflow/approval.ts`, `src/verify/manifest.ts`, `src/quality/`, `src/report/`); approval re-freezes the candidate immediately before the append (`CANDIDATE_CHANGED`), gate signals are SHA-bound and UNAVAILABLE never becomes PASS, report generated from evidence with cross-checks; evidence `evidence/m5/`; Sonar local Community mode (not Cloud), Vortex UNAVAILABLE, result files unsigned |
| Night Shift Control Center (static + loopback live) | IMPLEMENTED in competition release (`src/control/`); AI-patch UNTRUSTED trust model, negative-control card, Morning Report link; live `dawnops serve` binds `127.0.0.1` only and decisions go through `approveVerified`/`rejectVerified`; evidence `evidence/final/`, `site/` |
| One-command demo (REAL NIGHT WATCH + DETERMINISTIC REPLAY) | IMPLEMENTED (`src/demo/`, `npm run demo` / `demo:replay`); replay injects a captured Tirion candidate via `WorkerConfig.omegaPath` and is labelled; never presented as a new autonomous repair |
| Local scheduler entry point | IMPLEMENTED (`src/schedule/`, `dawnops schedule --at HH:MM`); host must stay powered and awake; not cloud SaaS; **≥6 h unattended overnight evidence NOT produced** |
| Tech Debt Night Crew, PR Babysitter | NOT STARTED (deferred by owner decision O2) |
