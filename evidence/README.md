# evidence/

Sanitized, committed evidence for DawnOps. Raw run data (full tool transcripts, worker HOMEs, Omega session stores, token-bearing state) is **never** committed; it stays in private scratch directories and is deleted or retained locally per `SECURITY.md`.

Rules: no secrets, no raw logs, no invented results. Paths are rewritten to `<HOME>` / `<SCRATCH>`. A file here proves only what its "Limitations" entry says. Hashes detect accidental change; they are not tamper-proof.

Layout: `runs/` (reserved), `screenshots/` (reserved), `logs/` (reserved), `m0/`–`m5/` (milestone evidence), `final/` (competition-release verification; concise, does not duplicate prior milestones). Judge-facing static site lives at repo-root `site/` (generated from the canonical run + final quality gate).

## M0 evidence index

All times UTC unless noted. "Actor" records which tool actually produced the thing. "Derived by" means Cursor ran a `jq`/`sed` transform over raw tool output (raw output retained only in scratch).

| ID | What it shows | Actor / tool | Artifact(s) | Classification | Limitations |
|---|---|---|---|---|---|
| M0-PROV-001 | New repo created during the event; old pre-event repo not used | GitHub API (read by Cursor) | `m0/provenance.json` | VERIFIED | Initial commit SHA is in `m0/provenance.json` and `progress.md` (added by the follow-up documentation commit; a commit cannot contain its own SHA). |
| M0-ENV-001 | Node 22 baseline, Omega 1.3.0, Tirion 0.4.0.980, pinned dev deps | Cursor shell | `m0/versions.json` | VERIFIED | Node 22 comes from keg-only Homebrew `node@22`, selected by `PATH` per shell. |
| M0-SPIKE-001 | Omega supervised a real Tirion worker; Tirion wrote the exact expected artifact; completion and exit status observed; empty HOME and a nonzero control surfaced as `failed` | Omega 1.3.0 CLI `omega subagent run` + Tirion 0.4.0.980 (ChatGPT subscription). Harness written by Cursor. | `m0/omega-tirion-spike/*` (summaries derived by Cursor) | VERIFIED (functional) | One tiny task; says nothing about repair quality. Omega CLI exposes no `confineShell`; isolation here relies on Tirion's own `--shell-sandbox required` plus a disposable HOME. |
| M0-SPIKE-002 | Minimal-HOME auth works (full and tight variants); empty HOME fails closed | same | `m0/omega-tirion-spike/ok-*-home.summary.json`, `fail-empty-home.*` | VERIFIED | Tested for auth continuity only, not for confinement against a hostile worker. |
| M0-SPIKE-003 | Credential leak scan: no needle or token pattern in exportable outputs | Cursor harness `spikes/omega-tirion/leak-scan.sh` | `m0/omega-tirion-spike/leak-scan.spike1.txt` | VERIFIED with FINDING | Scan covers spike 1 only. Worker-home state contains the credential *selector ID* (not a token); never export worker homes. |
| M0-SPIKE-004 | Omega checkpoint -> SIGKILL -> new process -> `resume`: completed steps not re-run, in-flight step re-ran once with the same idempotency key; negative control correctly FAILS | Omega-core 1.3.0 SDK; harness `spikes/omega-resume/spike.mjs` written by Cursor | `m0/omega-resume-spike/*` | VERIFIED (feasibility) | Synthetic tool steps, no Tirion in the loop, file-based saver, no tool journal. Not a product recovery guarantee. |
| M0-BUILD-001 | Tirion (via Omega) authored the TypeScript scaffold + `doctor` | Tirion 0.4.0.980 under Omega 1.3.0 | `m0/tirion-scaffold/scaffold.*`, `m0/prompts/scaffold-task.md` | VERIFIED | Cursor chose/pinned dev dependencies and ran `npm install` (Tirion had no network); Cursor wrote the docs, `.gitignore`, `.env.example`, evidence and spike harnesses. |
| M0-BUILD-002 | Review found 2 defects; regression-first fix. Attempt 1 FAILED (permission policy denied a command; Omega recorded `failed`); attempt 2 succeeded | Tirion under Omega; defects found by Cursor review | `m0/tirion-scaffold/fix*.*`, `m0/tirion-scaffold/fix-regression-red-state.npm-test.txt`, `m0/prompts/fix-task-attempt*.md` | VERIFIED | The denied command text is not in the receipt (Tirion reports only the denial class). |
| M0-VERIFY-001 | lint, typecheck, test (11/11), build, coverage, `npm audit`, `doctor --json` all exit 0 on the pre-commit working tree | Cursor ran the project scripts | `m0/verification/*` | VERIFIED (working tree) | Run before the first commit; the clean-clone re-run is M0-VERIFY-003. Coverage counts only loaded files: `src/doctor/exec.ts` and `src/cli/main.ts` are not covered by unit tests. |
| M0-VERIFY-003 | Clean clone of the pushed initial commit `4715fba…`: `npm ci`, lint, typecheck, test (11/11), build, audit, `doctor --json` all exit 0 | Cursor ran the project scripts on a fresh clone | `m0/verification/clean-clone.txt`, `clean-clone.doctor.json` | VERIFIED | Single machine (macOS arm64, Node 22.24.0); no CI run yet. |
| M0-VERIFY-002 | Test validity: 6 logic mutants all killed | Cursor (temp copy, not retained) | recorded in `progress.md` | VERIFIED | Leak-simulating mutants were skipped; canary-leak assertions are not mutation-validated (UNKNOWN). |

## M1 evidence index

Details, limitations and mutation tables: `m1/README.md`. Security review: `m1/security-review.md`. Final verification at the head SHA: `m1/verification/final.txt`.

| ID | What it shows | Actor / tool | Artifact(s) | Classification | Limitations |
|---|---|---|---|---|---|
| M1-RUN-001 | Event-sourced run model: 13 states, 18 event types, transition table as data, replay is pure and deterministic, `SUCCEEDED` unreachable without a human approval bound to candidate SHA + evidence digest, rejection final | Tirion under Omega (T1 A1-A5); Cursor reviewed and mutation-tested | `m1/prompts/t1-*`, `m1/tirion-receipts/t1-*`, `m1/mutation/mutation-t1-final.json`, `m1/summaries/a*-*.summary.json` | VERIFIED | Mutation 54/59 killed, 5 survivors judged equivalent. Approval actor is attested, not authenticated. |
| M1-LEDGER-001 | Append-only JSONL ledger: strict parser, validate-then-write, one `write` + `fsync`, torn-tail detection, idempotency by `eventId`, per-operation lock, real two-process races and SIGKILL tests | Tirion under Omega (T2 B1-B4) | `m1/prompts/t2-*`, `m1/tirion-receipts/t2-*`, `m1/mutation/mutation-t2*.json`, `m1/summaries/b*` | VERIFIED (process death) / UNKNOWN (power loss) | Not tamper-evident; single-writer assumption; the 3 `fsync` mutants are UNKNOWN; a kill inside one `write()` was not observed. |
| M1-WORKFLOW-001 | Stub Omega workflow (real `OmegaRuntime` + `AgentWorkflowRunner`, tools only, no model) over the ledger; ledger is the authority, checkpoint is a hint; SIGKILL at 5 boundaries recovers to a state equal to an uninterrupted run; negative controls detect duplicate effects; restart cannot bypass approval | Tirion under Omega (T3/T4 C1, C2, D1) | `m1/prompts/t3-*`, `m1/tirion-receipts/t3-*`, `m1/mutation/mutation-t3*.json`, `m1/summaries/c*` | VERIFIED (stubs) | **No Tirion repair worker, no investigation, no real verification exists in M1.** Mutation 37/41 killed, 4 survivors judged equivalent. The effect store is a stand-in for an external idempotency key. |
| M1-SEC-001 | Security review of 10 areas | Cursor (manual) | `m1/security-review.md` | VERIFIED with RESIDUALs | Approver authentication, tamper evidence, power-loss durability and lock races are residual risks. |
| M1-VERIFY-001 | lint, typecheck, build, tests, coverage, `npm audit` at the final head | Cursor ran project scripts | `m1/verification/final.txt`, `m1/summaries/coverage.report.txt` | VERIFIED (single machine) | macOS arm64, Node 22.24.0; no CI run yet. |

## M2 evidence index

Judge-readable summary, receipts, honest notes: `m2/README.md`. Security review: `m2/security-review.md`. Final clean-clone verification: `m2/verification/final.txt`.

| ID | What it shows | Actor / tool | Artifact(s) | Classification | Limitations |
|---|---|---|---|---|---|
| M2-FIXTURE-001 | Synthetic checkout fixtures (`broken` seeds one tax-on-undiscounted-subtotal bug; `clean` is the reference), differing by exactly one line | Tirion under Omega (E1) | `fixtures/checkout-regression/`, `m2/trusted-check/` | VERIFIED | Synthetic demo material. |
| M2-DETECT-001 | Trusted deterministic check + bounded investigator: broken => ISSUE => `PLANNED`; clean => `CLEAN`; hung check / missing runtime => `BLOCKED`; identical digests across two independent runs | Tirion under Omega (E1-E4); Cursor demo runner | `m2/demo/*.json`, `m2/README.md` | VERIFIED | No repair worker; plan is a stub; permission flags are a guardrail, not a sandbox; network not denied; macOS arm64 only. |
| M2-SEC-001 | Security review (injection, traversal, symlinks, env, caps, timeout/cleanup, network, malformed output) | Cursor (manual) | `m2/security-review.md` | VERIFIED with RESIDUALs | Network egress not prevented; escaped descendants; transient fixture swap. |
| M2-VERIFY-001 | lint, typecheck, build, 284 tests, audit; targeted mutation 11/12 then 12/12 | Cursor ran scripts | `m2/verification/final.txt`, `m2/mutation/` | VERIFIED (single machine) | `npm run test:coverage` fails 2 env-isolation tests (Node coverage re-injects `NODE_V8_COVERAGE`). |

## M3 evidence index

Details, honest attribution, digests: `m3/README.md`. Security review: `m3/security-review.md`. Final clean-clone verification: `m3/verification/final.txt`.

| ID | What it shows | Actor / tool | Artifact(s) | Classification | Limitations |
|---|---|---|---|---|---|
| M3-REPAIR-001 | Real Omega -> Tirion repair of the M2 regression in an isolated candidate copy: one-line change, policy accepted, identity bound, non-authoritative smoke clean, run stopped at `VERIFYING` (no `VERIFICATION_PASSED`) | Tirion 0.4.0.980 under Omega 1.3.0 (launched by product code); runner by Cursor | `m3/demo/*` | VERIFIED (one run) | Not independently verified; one synthetic task; worker network not denied; not an arbitrary-code sandbox. |
| M3-POLICY-001 | Deterministic patch policy: tamper examples on real on-disk candidates all rejected; legitimate fix accepted; 8/8 mutants killed | Tirion-authored code; Cursor mutation/tamper harness | `m3/demo/tamper-examples.json`, `m3/mutation/` | VERIFIED | Structure/size policy, not semantic judgement. |
| M3-BUILD-001 | How the code was built: three Tirion runs under Omega, two reported `failed` (permission_fail, recovery_exhausted) with verified-good work on disk | Tirion under Omega; Cursor review | `m3/tirion-receipts/`, `m3/prompts/` | VERIFIED | Denied permission request not named in the receipt. |
| M3-WATCHDOG-001 | External wall-clock watchdog around every Omega/Tirion invocation | Cursor harness `spikes/omega-tirion/watchdog.py`; in-product `runBounded` process-group kill + orphan sweep | `m3/tirion-receipts/*.receipt.json`, `m3/demo/attempt-1/candidate.json` | VERIFIED (never fired in real runs; fake-hang tests kill group) | Path-less escaped descendants not swept. |
| M3-SEC-001 | Security review (14 areas) | Cursor (manual) | `m3/security-review.md` | VERIFIED with RESIDUALs | See file. |
| M3-VERIFY-001 | lint, typecheck, build, tests, audit on a clean clone of the final commit | Cursor ran scripts | `m3/verification/final.txt` | VERIFIED (single machine) | macOS arm64, Node 22.24.0; no CI. |

## M4 evidence index

Details, canonical run, negative controls, honest attribution: `m4/README.md`. Security review: `m4/security-review.md`. Final clean-clone verification: `m4/verification/final.txt`.

| ID | What it shows | Actor / tool | Artifact(s) | Classification | Limitations |
|---|---|---|---|---|---|
| M4-CANON-001 | One real run: broken -> detected -> planned -> Tirion repair -> policy gate -> frozen candidate -> independent regression check (4/4) -> full suite (16/16) -> candidate unchanged -> `VERIFICATION_PASSED` -> `AWAITING_REVIEW`; not approved | Tirion 0.4.0.980 under Omega 1.3.0 (repair); DawnOps verifier; runner by Cursor | `m4/canonical-run/*` | VERIFIED (one run) | One synthetic task; check pins come from the repo at start; not a sandbox. |
| M4-NEG-001 | Verifier rejects: broken, comment-only, correct-target-but-broke-rounding (suite), candidate mutated (3 timings), wrong identity, replaced check; accepts the correct repair | DawnOps verifier; runner by Cursor | `m4/negative-controls/*` | VERIFIED | Hand-made candidates, no model. |
| M4-APPROVAL-001 | Approval binding against verification data on a copied test ledger | Test (Tirion-authored) | `test/unit/verify/approval-binding.test.ts` | VERIFIED (test) | Canonical run not approved; approver attested only. |
| M4-SUMMARY-001 | Deterministic morning-summary data contract, no LLM, cross-checked against ledger and evidence | Tirion-authored code | `m4/canonical-run/morning-summary.json` | VERIFIED | Data only; no UI. |
| M4-BUILD-001 | Built by Tirion under Omega in one run reported `failed` (`recovery_exhausted`), work verified independently | Tirion under Omega; Cursor review | `m4/receipts/` | VERIFIED | |
| M4-SEC-001 | Security review (14 areas) and 5/5 mutants killed | Cursor | `m4/security-review.md`, `m4/mutation/` | VERIFIED with RESIDUALs | See file. |
| M4-VERIFY-001 | lint, typecheck, build, tests, audit on a clean clone | Cursor ran scripts | `m4/verification/final.txt` | VERIFIED (single machine) | macOS arm64, Node 22.24.0; no CI. |

## M5 evidence index

Details, Sonar mode and limits, attribution: `m5/README.md`. Security review: `m5/security-review.md`. Final clean-clone verification: `m5/verification/final.txt`.

| ID | What it shows | Actor / tool | Artifact(s) | Classification | Limitations |
|---|---|---|---|---|---|
| M5-APPROVAL-001 | Approval accepted only for the exact verified candidate and evidence digest; candidate re-frozen immediately before the append; mutated, wrong-candidate, wrong-digest cases rejected with the ledger unchanged; rejection terminal | Tirion-authored code and tests (H1); canonical run NOT approved | `m5/proofs/approval-hardening.txt` | VERIFIED (test, copied ledgers) | Approver attested; freeze-to-append not atomic; library function only. |
| M5-MANIFEST-001 | Committed manifest pins both trusted checks; replaced check -> `CHECK_REPLACED`; drift test | Tirion-authored; digests re-computed by Cursor | `m5/proofs/manifest-*.txt`, `src/verify/trusted-checks.json` | VERIFIED | Does not stop a commit that edits check and manifest together. |
| M5-SONAR-001 | Real SonarQube analysis bound to the analysed SHA: source `3c71718` PASS (gate `DawnOps overall code`), verified candidate PASS; pre-fix `c31d0db` FAILED (S5850 bug, S8786 smell) and was fixed | Local SonarQube Community 26.12.0.136340 + scanner 8.5.0.16571; harness by Cursor | `m5/sonar/*`, `m5/sonar/pre-fix-c31d0db/*` | VERIFIED (local, one machine) | Not the event Sonar Cloud gate; `test/**` not analysed (cause UNKNOWN); 1 open minor smell; results unsigned. |
| M5-VORTEX-001 | Vortex status `disabled`; recorded UNAVAILABLE, never PASS | `tirion vortex status` | `m5/vortex/*` | UNAVAILABLE | Setup not attempted. |
| M5-GATE-001 | One deterministic gate (`candidateVerified`, `trustedChecks`, `patchPolicy`, `sonarCandidate`, `sonarSource`, optional `vortex`) -> `READY_FOR_REVIEW` / `BLOCKED`; UNAVAILABLE never PASS | Tirion-authored code | `m5/quality-gate.json`, `m5/proofs/quality-gate-tests.txt` | VERIFIED | |
| M5-REPORT-001 | Static, deterministic Morning Report generated from the canonical M4 run + gate; a real BLOCKED rendering from the pre-fix Sonar failure | Tirion-authored generator; run by Cursor | `m5/report/*` | VERIFIED | Static; no approval UI; screenshot is headless Chrome. |
| M5-BUILD-001 | Built by Tirion under Omega in two runs, both reported `failed` (`recovery_exhausted`), output verified independently | Tirion under Omega; Cursor review | `m5/receipts/`, `m5/prompts/` | VERIFIED | |
| M5-SEC-001 | Security review (17 areas) and 5/5 mutants killed | Cursor | `m5/security-review.md`, `m5/mutation/` | VERIFIED with RESIDUALs | See file. |
| M5-VERIFY-001 | lint, typecheck, build, tests, audit on a clean clone | Cursor ran scripts | `m5/verification/final.txt` | VERIFIED (single machine) | macOS arm64, Node 22.24.0; no CI. |

## Final (competition release) evidence index

Details: `final/README.md`. Verification: `final/verification/final.txt`. Security note: `final/proofs/security-review.txt`.

| ID | What it shows | Actor / tool | Artifact(s) | Classification | Limitations |
|---|---|---|---|---|---|
| F-UI-001 | Night Shift Control Center + screenshots from real canonical / live data | Tirion UI code; Cursor screenshots | `final/screenshots/`, repo `site/`, `docs/screenshots/` | VERIFIED | Static site is read-only; live server is loopback-only. |
| F-APPROVE-001 | Live approve through `approveVerified` on a controlled demo ledger | Tirion server; Cursor exercised | `final/proofs/approval-live.txt` | VERIFIED | Canonical run still unapproved; actor attested. |
| F-SCHED-001 | `dawnops schedule --at HH:MM` dry-run + waited replay run | Tirion scheduler; Cursor ran | `final/proofs/scheduler.txt`, `schedule-*.log` | VERIFIED | Host must stay awake; not ≥6 h unattended evidence. |
| F-SONAR-001 | Local Community Build analysis of release source `6c37973` and candidate: gate OK, 0 issues | Cursor harness + Docker Sonar | `final/sonar/`, `final/proofs/sonar-status.txt` | VERIFIED (local) | Not Sonar Cloud; `test/**` skipped; unsigned. |
| F-BUILD-001 | Tirion J1/J2a/J2b/J2c receipts | Tirion under Omega | `final/receipts/`, `final/prompts/` | VERIFIED | Some Omega statuses `failed` with valid deliverables (recorded). |
| F-VERIFY-001 | lint/typecheck/build/audit/`npm test` 397/397 once | Cursor | `final/verification/final.txt` | VERIFIED (one quiet run) | Load-sensitive tests can flake under host load. |

## Not evidenced yet (do not infer)

Event SonarQube Cloud main-branch gate · Vortex · ≥6 h unattended overnight run with interruption/resume · public write-capable deployment · video recording · human approval of the **canonical** M4 run (a controlled demo ledger was approved instead).
