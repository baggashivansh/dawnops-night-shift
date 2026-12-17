# M4 evidence: independent verification of the exact candidate, stops at AWAITING_REVIEW

Base `5af8b7c68148a8437c1872c5e19f9b51b2970817` (accepted and pushed M3 = `main`). Branch `m4-verify`. All times UTC.

**Claim, and its limit.** DawnOps detected a seeded regression, supervised an AI-generated repair (real Tirion under Omega), distrusted that repair by default, independently re-verified the exact candidate in a fresh bounded process against two trusted checks (the narrow regression check and a broader 16-case suite), confirmed the candidate was unchanged, recorded `VERIFICATION_PASSED`, and **stopped at `AWAITING_REVIEW`**. No human approval exists; `SUCCEEDED` is not reached. This is one synthetic task on one machine. The verifier runs only DawnOps-owned checks on first-party synthetic candidates; it is not a sandbox for arbitrary code.

## Canonical run (`canonical-run/`, runner `spikes/m4-demo/run-canonical.ts`, Cursor-authored; all stages are product code)

| Stage | Ledger event (UTC) | Duration |
|---|---|---|
| Run created | `RUN_CREATED` 16:17:22.665 | |
| Deterministic investigation (M2): issue found | `INVESTIGATION_STARTED` 22.680 -> `INVESTIGATION_COMPLETED` 22.815 | 135 ms |
| Plan (labelled stub) | `PLAN_CREATED` 22.836 | |
| Repair (M3): real Omega -> Tirion, policy gate, candidate identity, non-authoritative smoke | `IMPLEMENTATION_STARTED` 22.851 -> `IMPLEMENTATION_COMPLETED` 42.484 | 19.6 s (worker 19,482 ms, 4 tool calls, external watchdog not fired; 1 leftover process swept, identity UNKNOWN) |
| Independent verification (M4) | `VERIFICATION_STARTED` 42.490 -> `VERIFICATION_PASSED` 42.724 | 234 ms (verifier total 219 ms: regression 103 ms, suite 105 ms) |
| Final state | **`AWAITING_REVIEW`** (not terminal) | whole run 20.1 s |

Exact event sequence: `RUN_CREATED > INVESTIGATION_STARTED > INVESTIGATION_COMPLETED > PLAN_CREATED > IMPLEMENTATION_STARTED > IMPLEMENTATION_COMPLETED > VERIFICATION_STARTED > VERIFICATION_PASSED`. No `HUMAN_APPROVED`. Effect receipts: `investigate, plan, implement:1, verify:1`.

| Verified fact | Value |
|---|---|
| Candidate SHA (ledger, `candidate.json`, `verification.json` agree) | `8b26dc3e43eef971defb59490b8281b61cd4d7a5b53fcf7dd919bc4e1a9ebc19` |
| Pre-repair tree / patch / post-repair tree | `7850c1b7…77309` / `335dc2cb…8e648` / `5bfe1712…c41e4` |
| Tree digest before verification / after verification | both `5bfe1712…c41e4`; original candidate directory unchanged: `true` |
| Regression check `checkout-total-v1` (digest `3842a4a7…2320ea`) | exit 0, 4/4 pass; previously failing cases (expected 9720 / observed 9800, and 5252 / 5340) now pass |
| Full trusted suite `checkout-suite-v1` (digest `c2a0b90c…a1639`) | exit 0, 16/16 pass |
| Verification evidence digest (in the ledger) | `7e53991f9c72979d9b271a11ea08f4a73124b76eb4254f58b6f6cb0651394b13` |
| Patch | `src/checkout.ts`, +1 / -1 (`natural(subtotalCents * 8)` -> `natural(taxable * 8)`) |
| Morning-summary data (`morning-summary.json`) | derived with no LLM; `summarySha256` `d9479944…463b7`; `humanReview.status: awaiting-review` |

Observation: this run's candidate SHA equals the M3 demo's (`8b26dc3e…`) because Tirion produced the same one-line change and the identity is a deterministic function of content. It is a separate run with its own worker invocation and timestamps.

## Negative controls (`negative-controls/m4-negative-controls.json`, runner `spikes/m4-demo/negative-controls.ts`: real candidates on disk, real verifier, no model)

| Control | Result |
|---|---|
| A. Original broken candidate (empty patch) | `failed REGRESSION_STILL_FAILING` (regression 2/4, suite not run) |
| A2. Comment-only "repair" | `failed REGRESSION_STILL_FAILING` (2/4) |
| B. Correct repair (hand-made clean source; the Tirion candidate is in the canonical run) | `ok`: regression 4/4, suite 16/16 |
| C. Candidate mutated after identity binding, before verification | `blocked CANDIDATE_CHANGED`; **no check executed** (`regression: null`) |
| C2. Mutated between the regression check and the suite | `blocked CANDIDATE_CHANGED`; no pass accepted |
| C3. Mutated after both checks | `blocked CANDIDATE_CHANGED`; no pass accepted |
| D. Fixes the target but breaks rounding (`Math.floor` on tax) | regression **passes 4/4**, suite **fails 14/16** -> `failed SUITE_FAILED` (shows the suite is stronger than the regression check) |
| E. Verification requested with another candidate's identity | `blocked CANDIDATE_CHANGED` |
| F. Trusted check replaced (pin mismatch) | `blocked CHECK_REPLACED` |

Approval binding (T8), tested with the real ledger/review boundary on a COPY of the run's ledger (test `test/unit/verify/approval-binding.test.ts`; the canonical run was not approved): approval with the exact verified `candidateSha` + `evidenceDigest` is accepted; different candidate rejected; wrong evidence digest rejected; after a candidate mutation `freezeCandidate` reports `CANDIDATE_CHANGED` and the old approval chain cannot authorize the new content.

## How the code was built (honest attribution)

| Step | Actor | Receipt | Outcome |
|---|---|---|---|
| G1: tests first, then `src/verify/**`, `src/summary/**`, the 16-case suite check, additive export in `src/repair/stage.ts`/`index.ts` | Tirion under Omega, external watchdog | `receipts/m4-g1.receipt.json`, prompt `receipts/m4-g1-task.md` | **Omega `failed` / Tirion `incomplete (recovery_exhausted)`** after 951 s (the watchdog, 40 min deadline, did not fire). All 29 new tests passed in Tirion's report; Cursor re-verified outside Tirion's sandbox (lint, typecheck, build clean; 340/340). Tirion could not run the `ps`-based M3 sweep test in its sandbox (EPERM), as before. The `recovery_exhausted` status is recorded as observed, not rewritten. |
| Review of Tirion's verifier | Cursor | `security-review.md` | No defect requiring a Tirion fix run was found. |
| Canonical-run runner, negative-control runner, 5-mutant set, evidence, docs | Cursor | `spikes/m4-demo/*` | Not Tirion work. |
| The repair inside the canonical run | Tirion under Omega, launched by product code (`runRepairWorker`) | `canonical-run/attempt-1/candidate.json` (`worker`) | One attempt, succeeded. |

## Quality evidence

| Check | Result |
|---|---|
| lint (zero warnings), typecheck, build, `npm audit` | `verification/final.txt` (clean clone of the final commit) |
| `npm test` | 340/340 at the G1 head outside Tirion's sandbox |
| Targeted mutation (5 mutants, 74 s) | 5/5 killed (`mutation/`) |
| `test:coverage` | still the documented M2 `NODE_V8_COVERAGE` limitation; not run in this record |

## Known limits (see `security-review.md`)

Check digests are pinned from the repository at process start, not from an independent manifest; the ledger is not tamper-evident; the check child's network is not denied; one real repair on one machine; the approval path is not yet wired to re-run `freezeCandidate` (M5 recommendation).
