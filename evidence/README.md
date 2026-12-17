# evidence/

Sanitized, committed evidence for DawnOps. Raw run data (full tool transcripts, worker HOMEs, Omega session stores, token-bearing state) is **never** committed; it stays in private scratch directories and is deleted or retained locally per `SECURITY.md`.

Rules: no secrets, no raw logs, no invented results. Paths are rewritten to `<HOME>` / `<SCRATCH>`. A file here proves only what its "Limitations" entry says. Hashes detect accidental change; they are not tamper-proof.

Layout: `runs/` (future per-run bundles), `screenshots/` (future), `logs/` (future), `m0/` (milestone 0 foundation evidence).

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

## Not evidenced yet (do not infer)

Sonar/Vortex integration, any DawnOps run lifecycle, investigation, patch policy, independent verifier, human approval, morning report, scheduled or unattended operation. All are future milestones.
