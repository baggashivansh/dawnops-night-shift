# M3 evidence: bounded repair (Omega -> Tirion), policy-gated, stops at VERIFYING

Base `65e96587c9a85758d914c5ef7d77a6ce5d9d4239` (accepted M2 = `main`). Branch `m3-repair`. All times UTC.

**Claim, and its limit.** One real M2 regression (checkout tax, expected 9720, observed 9800) was handed to a real Tirion worker supervised by Omega in an isolated candidate copy. Tirion changed one line in one file. DawnOps (deterministic code, not the worker) inspected the diff, bound it to a candidate identity, ran the trusted check once as a **non-authoritative** smoke check, and the run stopped at `VERIFYING`. The candidate is **not** independently verified (M4), there is no Sonar/Vortex gate and no morning report (M5), and no human approval exists. M3 is safe only for controlled first-party/demo targets.

## Real repair demonstration (`demo/`, produced by `spikes/m3-demo/run-demo.ts`, Cursor-authored runner; product code does everything else)

| Item | Observed |
|---|---|
| Ledger events | `RUN_CREATED > INVESTIGATION_STARTED > INVESTIGATION_COMPLETED > PLAN_CREATED > IMPLEMENTATION_STARTED > IMPLEMENTATION_COMPLETED > VERIFICATION_STARTED`; final state `VERIFYING`; no `VERIFICATION_PASSED`; `halted: true` (`demo/run-summary.json`) |
| Effect receipts | `investigate`, `plan`, `implement:1` only |
| Contract given to Tirion | `demo/attempt-1/task.md` (facts + rules; does not contain the fix) |
| Pre-repair tree digest | `7850c1b70359eee704e7f76bd907cc9c29dbecad1f9c1f665064b40db5d77309` (equals the M2 evidence digest of the authoritative broken fixture) |
| Post-repair tree digest | `5bfe17129642e1bbdb41745db58b73ec8f3a380723c69d0139a39372a46c41e4` |
| Patch digest | `335dc2cbaecdc85224e710cd6bb8fe2a34f5cc9f155e6e56e8dd5435ed98e648` |
| Candidate SHA (bound into the ledger) | `8b26dc3e43eef971defb59490b8281b61cd4d7a5b53fcf7dd919bc4e1a9ebc19` |
| Candidate source (stored as `.txt` so the linter does not treat evidence as code) | `demo/attempt-1/candidate-src/checkout.ts.txt` |
| Changed paths / lines | `src/checkout.ts`; +1 / -1 (`natural(subtotalCents * 8)` -> `natural(taxable * 8)`) |
| Policy decision | accepted, 0 violations (`demo/attempt-1/candidate.json`) |
| Worker | Omega `succeeded` / worker `succeeded` / exit 0; Tirion `completed` / `success`, 4 tool calls; 22,993 ms; external watchdog deadline 900 s + 0.25 s grace, **not fired**; 1 leftover process killed by the post-exit sweep (identity not recorded: UNKNOWN) |
| Smoke check | trusted check on the candidate: clean (non-authoritative) |
| Outer harness watchdog | `tirion-receipts/m3-demo.watchdog.json` (`exited`, 25.3 s of a 1500 s deadline) |
| Tamper rejections | `demo/tamper-examples.json` (real on-disk candidates, simulated by hand): legitimate fix accepted; trusted check modified, `package.json` + outside path, extra file, symlink escape, oversized patch, and fix plus malicious test file were each rejected as a whole |

Observation, not a claim: the candidate source equals the `clean` fixture's `src/checkout.ts` byte for byte. That is the expected result of the minimal correct repair on this synthetic bug; it is not evidence about repair quality in general (one task, one run).

## How the code was built (honest attribution)

| Step | Actor | Receipt | Outcome |
|---|---|---|---|
| F1: tests first, then `src/repair/**`, additive runner/investigator hooks, `stopAt:'VERIFYING'` | Tirion under Omega | `tirion-receipts/m3-f1.receipt.json`, prompt `prompts/m3-f1-task.md` | **Omega `failed` / Tirion `permission_fail`** after 495.8 s: a non-interactive (`fail-on-ask`) permission request stopped the run; the denied request is not named in the receipt. Substantial correct work existed on disk (verified: in scope, typecheck passed, 302/303 tests). |
| F2: finish, add missing tests, fix lint and one test | Tirion under Omega | `m3-f2.receipt.json`, `prompts/m3-f2-task.md` | Omega `succeeded`, 460 s. Tirion could not run the `ps`-based orphan-sweep test inside its own sandbox (EPERM); verified outside the sandbox by Cursor. |
| F3: four review fixes (real Tirion JSON shape, flaky 1 s test deadline, failure receipts `attempt.json`, sweep path boundary) | Tirion under Omega | `m3-f3.receipt.json`, `prompts/m3-f3-task.md` | **Omega `failed` / Tirion `incomplete (recovery_exhausted)`** after 338 s, yet all four fixes were present and verified independently (lint/typecheck/build clean, 311/311 tests, repair suite 5/5). |
| Review that produced F3 | Cursor | this README, `security-review.md` | Found: the worker parser read camelCase keys invented by the fake, not the real snake_case Tirion shape; a full-suite flake (1 s deadline under load); no receipt for failed attempts; prefix-matching sweep. |
| Demo runner, tamper demo, watchdog harness, mutation set, evidence, docs | Cursor | `spikes/m3-demo/*`, `spikes/omega-tirion/watchdog.py` | Not Tirion work. |
| The repair in the demo itself | Tirion under Omega, launched by the product's `runRepairWorker` | `demo/attempt-1/candidate.json` (`worker`) | One attempt, succeeded. |

All three build runs and the demo ran under the external wall-clock watchdog `spikes/omega-tirion/watchdog.py` (35, 30, 25 and 25 minute outer deadlines); it never fired (`tirion-receipts/*.receipt.json` embed the records). The F1/F3 "failed" Omega statuses are recorded as observed; acceptance of work never relied on them.

## Quality evidence

| Check | Result |
|---|---|
| `npm run lint` (zero warnings), `typecheck`, `build`, `npm audit` | see `verification/final.txt` (clean clone of the final commit) |
| `npm test` | 311/311 at the F3 head (one earlier full-suite run had 1 flaky failure, root-caused to a 1 s fake-worker deadline under load and fixed in F3; repair suite 5/5 green afterwards) |
| Targeted mutation of the policy gate and identity (8 mutants) | **8/8 killed** (`mutation/`) |
| `npm run test:coverage` | still affected by the documented M2 `NODE_V8_COVERAGE` limitation; not chased |

## Known limits (see `security-review.md`)

Worker network not denied; worker can read the linked credential; escaped descendants whose command line lacks the attempt path are not swept; policy judges structure and size, not semantics; no adversarial-comment test against the real worker; single machine (macOS arm64, Node 22.24); one real repair only.
