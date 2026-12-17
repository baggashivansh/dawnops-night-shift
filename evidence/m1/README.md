# evidence/m1: run model, ledger, stub Omega workflow

All code under `src/run/`, `src/ledger/`, `src/workflow/` and all tests under `test/unit/{run,ledger,workflow,recovery}/` were authored by **Tirion 0.4.0.980 under Omega 1.3.0 supervision**. Cursor authored: the scope-check harness (`spikes/omega-tirion/scope-check.sh`), the mutation harness and mutant lists (`mutation/`), the task prompts, the `package.json` dependency pin of `@future-agi/omega-core@1.3.0`, this evidence and the documentation, plus review/verification commands. Cursor did not write any file under `src/` or `test/`.

Raw Omega receipts, Tirion worker homes and full TAP logs stay in scratch (not committed). Everything here is derived or sanitized (`<HOME>`, `<SCRATCH>`, `<REPO>`).

## Layout

| Path | Content |
|---|---|
| `prompts/` | Exact task prompts given to Tirion (T1 A1-A5, T2 B1-B4, T3/T4 C1, C2, D1) |
| `tirion-receipts/` | Per task: derived Omega/Tirion receipt, Tirion final report text, tool activity list. `*.attempt.*` = archived non-final attempts |
| `summaries/` | Test-log summaries (totals + failing test names), lint/typecheck/build output, coverage report |
| `mutation/` | Mutant definitions, harness, results (`mutation-t1-final`, `mutation-t2`, `mutation-t2-targeted`, `mutation-t3`, `mutation-t3-rerun`) |
| `hashes/` | SHA-256 of the test files at each red commit; used to prove the tests were not edited by the green phase |
| `security-review.md` | Security review (10 areas) |
| `verification/final.txt` | Final independent verification at the M1 head SHA |

## Honest notes on the Omega receipts

Omega reported `failed` (Tirion outcome `incomplete/recovery_exhausted`, worker exit 1) for A1, A4, B1 and C1 even though the deliverables were present and valid. The receipts keep that status unaltered; correctness was established by independent verification (lint, typecheck, build, tests, scope check, test hashes), not by the Omega status.

Archived attempts:

- `t1-a1-attempt1-infra`: launched with `nohup`; Omega died with the launching shell and Tirion hung with no model turn. Killed; empty receipt; no claim.
- `t1-a3-run2-verify-only`: an accidental overlapping second Tirion run (a retry after an approval-card UI error that had in fact started the first run). The first run's Omega receipt was overwritten. The red state was re-derived independently, and the tree was verified. Disclosed as a deviation.
- `t2-b4-orphan-killed`: same UI error started a Tirion without Omega; killed, then one supervised run was made.

## Mutation results (logic mutants, textual, one per run; harness `mutation/mutate.mjs`)

| Target | Mutants | Killed | Survived | Survivor classification |
|---|---:|---:|---:|---|
| `src/run/` (T1) | 59 | 54 | 5 | all 5 equivalent (unobservable) |
| `src/ledger/` (T2) | 48 | 36 | 12 | 9 equivalent/defence-in-depth/untestable by construction; **3 are `fsync` removals = UNKNOWN** (only power loss could distinguish) |
| `src/workflow/` (T3/T4) first pass | 41 | 27 | 14 | 10 were real test gaps |
| `src/workflow/` after D1 gap tests | 41 | 37 | 4 | W07 (terminal re-check when already halted, unreachable defensive guard), W19 (`candidate.attempt` vs `attemptsStarted`, equal by invariant), W22 (`!duplicate` on review hook, unreachable because the ledger-first loop never completes a durable step twice), O01 (a checkpoint for a halted run is harmless because every tool skips on ledger state); all 4 judged equivalent, not proven by a test |

The 10 workflow gaps closed by D1 (13 tests, all green on the unchanged C2 code, no production defect found): `maxAttempts`/signal identity conflict, invalid stage reason codes, digest/candidate propagation, repeated BLOCKED cycles with distinct resume ids, ledger authority when the effect file is deleted, duplicate effect receipts, cross-run checkpoint binding, skip-ahead checkpoint rejection, review-hook once-only.

Limitations: textual mutants chosen by Cursor, not an exhaustive operator set; "equivalent" is a judgement.

## Coverage critique (Node test coverage, 261 tests; not a quality claim)

Overall line 99.64 % / branch 97.26 % / function 98.10 % **including test files**; the figures hide the following:

Source files with uncovered lines or sub-100 % branches:

- `src/ledger/lock.ts` lines 52-53, 57-59: the lock-file identity-changed-before-unlink path (returns false) and the `ENOENT`-tolerated / other-error-rethrown path in stale-lock removal. The stale-takeover race is untested by construction.
- `src/ledger/fsops.ts` lines 82-84: close-then-rethrow when opening/validating a file fails after `open` succeeded.
- `src/ledger/ledger.ts`: one function not entered (95.65 % functions).
- `src/workflow/workflow.ts` lines 65-66: rethrow when the Omega runner itself throws (not a tool-step failure); needs an Omega fault injection that is not available through public APIs.
- `src/workflow/effects.ts` (92 % branches), `checkpoint.ts` (91 %): remaining corruption-shape branches.
- `src/doctor/workspace.ts` (82 % branches), `run.ts`, `probe.ts`: M0 code.

Files NOT measured at all (never imported by a test): `src/doctor/exec.ts`, `src/cli/main.ts` (M0 process-spawning and entry wrapper).

Behaviours no test can establish on this machine: `fsync` effectiveness (power loss), a SIGKILL inside a single `write()` (torn tails are simulated), EPERM on a real second OS user, the lock-takeover race, PID reuse.

## Test inventory (final)

261 tests: run model (table-driven over 13 states x 18 event types, BFS reachability), ledger (real two-process races, SIGKILL during append sequences, adversarial inputs), workflow (8 scenarios, effects, review, idempotency, Omega wiring with no model/provider and a network spy), recovery (28 tests: 19 real-process SIGKILL cases across the five boundaries compared with an uninterrupted golden run, 2 approval/rejection across fresh processes, 3 checkpoint-loss variants, 2 negative controls proving the harness detects duplicated effects, 2 checkpoint-binding gap tests).
