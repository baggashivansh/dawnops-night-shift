# M5 evidence: quality gate, hardened human review, Morning Report

Base `c31d0dbabfbb880c503f228d4f3f2300a346f3f2` (accepted and pushed M4 = `main`). Branch `m5-report`. All times UTC. Source commit analysed by Sonar: `3c7171836ab739fe2af9748d7edba5d2a9dada99`.

**Claim, and its limit.** For the canonical M4 run, DawnOps now produces one deterministic quality-gate result and a static, judge-readable Morning Report generated only from the recorded evidence. Approval is hardened so a human decision is accepted only for the exact candidate that was verified, re-frozen immediately before the ledger append. The canonical run **remains unapproved** (`AWAITING_REVIEW`); no `HUMAN_APPROVED` was appended. This is one synthetic task on one machine. Sonar ran in the strongest mode available without owner credentials: a **local, ephemeral SonarQube Community Build** with a stricter, overall-code quality gate. It is **not** the event's SonarQube Cloud main-branch gate (still BLOCKED pending an owner-created org/project). Vortex is **UNAVAILABLE**.

## What each M5 question is answered by

| Question | Mechanism | Evidence |
|---|---|---|
| Is this exact candidate still the verified one? | `approveVerified()` replays the ledger, requires current identity == ledger-verified identity == approval identity and approval evidence digest == verified evidence digest, then re-freezes the candidate immediately before the append; any failure -> `CANDIDATE_CHANGED`. No full re-verification. | `proofs/approval-hardening.txt` (5 scenarios, all pass), mutants A1/A2 |
| Did the independent quality/security gate pass? | `src/quality/`: five required signals (`candidateVerified`, `trustedChecks`, `patchPolicy`, `sonarCandidate`, `sonarSource`) plus optional `vortex`; overall `READY_FOR_REVIEW` or `BLOCKED`; `UNAVAILABLE` never becomes `PASS` | `quality-gate.json`, `proofs/quality-gate-tests.txt` |
| What happened overnight? | Morning Report timeline from the run's recorded events | `report/morning-report.html` |
| What exactly must the human review? | exact diff, binding values (candidate SHA, evidence digest), safety checklist | same |
| Can the human decide without trusting AI prose? | Report facts come from `morning-summary.json` + `verification.json` + `run-summary.json` + candidate receipt + quality gate, cross-checked (`REPORT_INCONSISTENT` on any mismatch); the approval path re-checks the bytes | `report/report-data.json`, tests |

## Trusted-check manifest (T2)

`src/verify/trusted-checks.json` pins `checkout-total-v1` and `checkout-suite-v1` by path, sha256, version and purpose. `pinChecks()` now takes digests from the committed manifest instead of hashing the repo files at startup, so editing a trusted check without updating the manifest fails (`CHECK_REPLACED`, and a CI-style drift test). Digests verified independently with `shasum -a 256` (`proofs/manifest-digests.txt`): `3842a4a7…2320ea` and `c2a0b90c…a1639`, identical to the M4 evidence. A committed manifest is protection against accidental or unreviewed drift, not against someone who can edit both the check and the manifest in the same commit; that is what review is for.

## Sonar (T3)

- Mode: local SonarQube Community Build `26.12.0.136340` (Docker image `sonarqube:community`, `sha256:823d10b1…`), scanner `SonarScanner CLI 8.5.0.16571` (image `sonarsource/sonar-scanner-cli:latest`, `sha256:8bb84373…`), harness `spikes/m5-sonar/run-sonar.ts` (Cursor-authored infrastructure, not product code). No commercial features assumed; no PR analysis; admin password rotated and a token minted per fresh instance, kept in a 0700 scratch directory, never written to evidence.
- Gate: the built-in "Sonar way" gate only judges *new* code, so a first analysis passes vacuously with zero conditions (observed). The harness therefore creates `DawnOps overall code`, evaluated by SonarQube itself on the whole analysed tree: bugs = 0, vulnerabilities = 0, security hotspots reviewed = 100 %, reliability / security / maintainability rating = A. It is stricter than the default, not weaker.
- Binding: each analysis carries `-Dsonar.scm.revision=<sha>`; the harness reads the revision back from the CE analysis and the product code compares it to the expected SHA (candidate: the candidate identity digest `8b26dc3e…ebc19`, which analysed the exact verified `src/checkout.ts` extracted from `evidence/m4/canonical-run/attempt-1/candidate-src/`; source: commit `3c71718…`, a `git archive` of that commit). A different SHA yields `UNAVAILABLE`/`STALE_ANALYSIS`.

| Subject | Analysed SHA | CE | Gate | Issues | Result |
|---|---|---|---|---|---|
| Source tree at `3c71718` (`src`, `spikes`) | `3c7171836ab739fe2af9748d7edba5d2a9dada99` | SUCCESS | `DawnOps overall code` OK | bugs 0, vulnerabilities 0, code smells 1 (`typescript:S7737` MINOR, `src/quality/gate.ts:13`, **open, not suppressed**), hotspots 0 | PASS |
| Verified candidate `src/checkout.ts` | `8b26dc3e43eef971defb59490b8281b61cd4d7a5b53fcf7dd919bc4e1a9ebc19` | SUCCESS | OK | 0 / 0 / 0 / 0 | PASS |

**Real finding, real fix.** The first analysis of the M4 source (`c31d0db`, kept as `sonar/pre-fix-c31d0db/`) **failed the gate**: `typescript:S5850` (BUG) and `typescript:S8786` (code smell) at `src/repair/policy.ts:32`, the `lines()` regex `/[^\n]*\n|[^\n]+$/g`, which is super-linear on a long line without a newline (reachable from a worker-produced patch; bounded in practice by the 32 KiB file cap). It was fixed by Tirion (task H2, regression/characterisation tests first, linear scan, no regex) and the re-analysis passes. `report/blocked-example/` renders the **BLOCKED** report for the pre-fix analysis, the genuine failing-gate path.

**Limitations (all observed, none hidden).**
1. `test/**` is **not** analysed. With tests included, the scanner's JavaScript bridge stopped responding ("bridge server is unresponsive", memory suspected on a 3.9 GB Docker VM shared with the server and an emulated amd64 scanner) on four attempts with several settings (default heap, 2 GiB heap, reduced server heaps, build tsconfig). The cause was not isolated (UNKNOWN). The earlier analysis of `c31d0db` did include tests (it succeeded before the new test files existed). The harness runs `src,spikes` with `SONAR_SKIP_TESTS=1`; the failure logs from those attempts were not preserved.
2. Local, ephemeral, not the event SonarQube Cloud project; not reproducible from this repo alone without Docker and the two images. Results were produced on one machine.
3. The `3c71718` analysis covers the source at that commit; later commits only add evidence and docs, and Cursor harness edits (`spikes/`), which are therefore not what was analysed (the report prints the analysed SHA, never the later head).
4. One minor smell (S7737, `src/quality/gate.ts:13`) is open; recommended for the next Tirion pass.

## Vortex (T4, at most 15 minutes)

`tirion vortex status --json` reports phase `disabled` ("Vortex is off"; `vortex/tirion-vortex-status.json`). Enabling it needs a SonarQube project whose organization offers Vortex and persists a token in the host Tirion configuration; that was not attempted (host config mutation, and Vortex is a build-time assist around Tirion edits, not an independent analysis of the finished candidate). Recorded as `UNAVAILABLE` / `VORTEX_NOT_CONFIGURED` (`vortex/vortex.json`). It is optional, is listed in `optionalUnavailable`, and is never shown as PASS.

## Quality gate (T5) and report (T6-T9)

`quality-gate.json`: `overall READY_FOR_REVIEW`, `blockedBy []`, `optionalUnavailable ["vortex"]`, `qualityGateSha256` `d8ef380f…` is recomputed on every load (rebuild-and-compare; a hand-edited gate is `REPORT_INCONSISTENT`).

`report/morning-report.html` (+ `morning-report.png`, `report-data.json`) is generated by `node src/report/generate.ts evidence/m4/canonical-run evidence/m5/quality-gate.json evidence/m5/report/morning-report.html evidence/m5/report/report-data.json`; no LLM, no hand-typed numbers, deterministic. Values displayed: Expected 9720 / Observed 9800 (and 5252 / 5340), Tirion 1 file / 1 line, patch policy PASS, regression 4/4, suite 16/16, candidate unchanged, detected -> verified 19.9 s (run 20.1 s), AWAITING REVIEW, READY FOR REVIEW, Sonar candidate PASS, Sonar source PASS, Vortex UNAVAILABLE, approval required. Structure: header, headline, status banner with at-a-glance strip, incident, investigation, repair, verification, quality, safety, timeline, exact diff, decision panel (buttons disabled; binding values; digest footer). Static page: no script, no handler, no external URL, CSP meta, system fonts.

## How it was built (honest attribution)

- **Tirion under Omega + external watchdog** authored all product code: H1 (`src/workflow/approval.ts`, `src/verify/manifest.ts` + manifest, `src/quality/**`, `src/report/**`, tests) and H2 (`lines()` fix, signal detail/conditions, presentation). Both runs: Omega `failed`, Tirion `incomplete (recovery_exhausted)`, with valid output verified independently (`receipts/m5-h1.receipt.json`, `receipts/m5-h2.receipt.json`, prompts in `prompts/`). Watchdog never fired. Each reported its only failing test as the sandbox-limited `ps` orphan-sweep test; outside the sandbox the full suite is green.
- **Cursor** wrote `spikes/m5-sonar/run-sonar.ts`, `spikes/m5-demo/build-quality-gate.ts` (harnesses), mutants, evidence and docs, ran Sonar, generated the report, and reviewed/verified. No product code in `src/` or `test/` was written by Cursor.

## Mutation (T10, 5 mutants, 38 s)

`mutation/`: A1 evidence-digest binding dropped, A2 candidate-change at approval ignored, Q1 stale Sonar SHA accepted, Q2 UNAVAILABLE accepted for required signals, R1 `<` not escaped: **5/5 killed** by `test/unit/{approval,quality,report}`.

## Not claimed

No approval of the canonical run; no interactive approval UI or CLI (the report is static; `approveVerified` is a library function exercised by tests on copied ledgers); approver identity is attested, not authenticated; ledger not tamper-evident; Sonar Cloud main gate not done; Vortex not done; tests not scanned by Sonar; one machine, no CI.
