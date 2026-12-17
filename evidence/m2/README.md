# evidence/m2: Regression Night Watch, deterministic detection

**What this proves:** DawnOps detects a real, reproducible regression in a synthetic checkout application through the M1 workflow, using a trusted deterministic check (no model involved); a clean application ends `CLEAN`; infrastructure failure ends `BLOCKED`, never a false regression. **What it does not do:** repair anything. There is no repair worker, no patch generation, no Sonar/Vortex, no GitHub automation. The plan step is a labelled deterministic stub; `implement`/`verify` fail closed (`NOT_IMPLEMENTED_IN_M2`).

Authorship: everything under `src/investigator/`, `fixtures/`, the new tests and the `stopAt` change in `src/workflow/` was written by **Tirion 0.4.0.980 under Omega 1.3.0** (receipts in `tirion-receipts/`). Cursor wrote the demo runner (`spikes/m2-demo/run-demo.ts`), the mutation harness/mutants, prompts, this evidence and the docs, and reviewed/verified. The fixtures are synthetic competition/demo material (see `fixtures/checkout-regression/README.md`).

## The demonstration (real ledger, effect store, checkpoint store, Omega workflow, real investigator)

Source: `demo/*.json`, produced by `node spikes/m2-demo/run-demo.ts <dir>` on copies of the fixtures. Run twice; the digests below were identical both times (only `inspectedAt`/`durationMs` differ).

| Run | Fixture | Verdict | Event sequence (ledger) | Final status |
|---|---|---|---|---|
| A broken | `checkout-regression/broken` | ISSUE | `RUN_CREATED > INVESTIGATION_STARTED > INVESTIGATION_COMPLETED > PLAN_CREATED` | `PLANNED` (stopped before implementation, `halted:true`) |
| B clean | `checkout-regression/clean` | CLEAN | `RUN_CREATED > INVESTIGATION_STARTED > NO_ISSUE_FOUND` | `CLEAN` (terminal) |
| C hung check (500 ms timeout) | broken | BLOCKED | `RUN_CREATED > INVESTIGATION_STARTED > RUN_BLOCKED` `CHECK_TIMEOUT` | `BLOCKED` |
| D missing Node runtime | broken | BLOCKED | `RUN_CREATED > INVESTIGATION_STARTED > RUN_BLOCKED` `RUNTIME_UNAVAILABLE` | `BLOCKED` |

## Seeded regression (documented, not hidden)

A checkout computes `tax` on the UNDISCOUNTED subtotal in `broken/` (one expression; `diff broken/src/checkout.ts clean/src/checkout.ts` shows exactly one line). Orders without a discount are right; any discounted order is over-taxed. Two of four fixed cases expose it:

| Case | Expected total | Broken observed |
|---|---:|---:|
| 10 % off a 10000-cent order (tax must be on 9000) | 9720 | 9800 (tax 800 vs 720) |
| 20 % off a 5500-cent order (drops below free shipping) | 5252 | 5340 (tax 440 vs 352) |

Direct reproduction (no DawnOps): `trusted-check/broken.stdout.json` (exit 1) and `clean.stdout.json` (exit 0); `trusted-check/exit-codes.txt`.

## Evidence binding

The ledger holds only a digest. `INVESTIGATION_COMPLETED.evidenceDigest` (or `NO_ISSUE_FOUND.evidenceDigest`) = `factsSha256` = SHA-256 of the canonical compact JSON of the facts: `{schemaVersion, kind, checkId, checkSha256 (script bytes), fixture{name, treeSha256}, verdict, cases[{id, expected, observed, pass}]}`. The evidence file (`investigationEvidence` in each demo JSON) adds `inspectedAt` and `durationMs`, which are recorded but not digest-bound (the ledger event timestamp attests time).

| Run | `factsSha256` (ledger evidenceDigest) | fixture `treeSha256` |
|---|---|---|
| A broken | `f2c2fafcfc8f3a6309e12d1aca45c0749474a17be3b7524aa8ea7fa9199efd35` | `7850c1b70359eee704e7f76bd907cc9c29dbecad1f9c1f665064b40db5d77309` |
| B clean | `7969a09d1574cd77788ee3f074dcd231899a4834f04382d2d9868d0f70d35b06` | `136baca52be1d7017bac41a275e04bb0b2ba6635e2710f74323cd613f4f88b42` |

Both runs used the same check script digest `3842a4a738298061625ce4ab1b8c2323b7fa1ec878ed78dddab1cd253a2320ea`. The "candidate SHA" for M2 is the fixture tree digest (content addressed, independent of git, mtimes and permissions). It is re-computed after the run; a change gives `FIXTURE_CHANGED`.

## Classification table (implemented, tested)

`clean` = exit 0 + valid output + all cases pass. `issue` = exit 1 + valid output + at least one failing case. Everything else is `blocked` with a fixed code: `FIXTURE_INVALID`, `FIXTURE_CHANGED`, `RUNTIME_UNAVAILABLE`, `CHECK_TIMEOUT`, `CHECK_OUTPUT_TOO_LARGE`, `CHECK_OUTPUT_MALFORMED`, `CHECK_RESULT_MISMATCH` (exit code disagrees with verdict), `CHECK_EXIT_UNEXPECTED` (incl. exit 70), `CHECK_SIGNALED`, `EVIDENCE_WRITE_FAILED`.

## Receipts and honest notes

| Task | Tirion/Omega | Result |
|---|---|---|
| E1 RED (fixtures, check, skeletons, tests) | Omega `timed_out`, Tirion `cancelled`, 7,997,822 ms | Tirion had written all files and a final report, but the run only ended when Omega timed it out after 2 h 13 min, although the configured limit was 50 min. Cause of the hang and of the late timeout: UNKNOWN. I killed the leftover process after the Omega exit file appeared, verified the deliverable independently (scope check, lint, typecheck, build, 265 pass / 16 expected red) and used it. Not a clean success. |
| E2 GREEN (investigator, runner, `stopAt`) | succeeded, 458 s | Tirion reported 281/281; my independent run in my shell found 2 failures (macOS symlinked `TMPDIR`); recorded in `summaries/e2-green.test.log.summary.json`. |
| E3 (symlinked check path) | succeeded, 143 s | Regression-first fix, 283/283. |
| E4 (environment-isolation test) | succeeded, 128 s | Closed mutant N11; auto-review first blocked the launch as "Tirion workers not allowed in M2"; this was an implementation task, so I retried through the approval card. |

## Mutation (targeted, 12 mutants on classification/safety logic, 2 min 49 s)

11 killed, 1 survived (N11, `env: process.env`), closed afterwards by `environment.test.ts` (re-run: killed). Mutants: post-run tree compare, exit/verdict consistency, unexpected exit codes, timeout code, UTF-8 code, clean-as-issue, `pass` flag cross-check, output cap, group kill, non-regular entries, env inheritance, permission flags. Not exhaustive; chosen by Cursor. Files: `mutation/`.

## Coverage gaps (no percentage target)

Overall 99.58 % lines / 96.77 % branches / 98.00 % functions (including test files). Meaningful gaps in M2 code: `src/investigator/evidence.ts` lines 51-53 (cleanup when the atomic write fails mid-way), `src/investigator/runner.ts` branches 85 % and functions 85 % (error-handling paths, e.g. pipe errors and the `kill` fallback; not itemised by line), `src/investigator/investigator.ts` one function not entered, `src/investigator/fixture.ts` 95 % branches, trusted check script 82 % branches (internal-error paths; not itemised). `npm run test:coverage` itself fails 2 env-isolation tests because Node's coverage mode re-injects `NODE_V8_COVERAGE` into children (`npm test` passes); see `security-review.md` F-2.

Not tested: network denial, a descendant escaping the process group, transient fixture swaps, and any non-macOS platform (the darwin-only env workaround).
