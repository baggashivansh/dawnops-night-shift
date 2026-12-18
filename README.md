# DawnOps

### The autonomous night shift for software teams

> **Your engineering team went home. DawnOps didn't.**

DawnOps watches for regressions while the team is away, has a coding agent propose a bounded fix, and then **refuses to trust that fix**. It checks the patch against policy, freezes the exact candidate, re-verifies it independently, runs static analysis, and stops at **`AWAITING_REVIEW`**. A human stays the final authority.

**Omega supervises. Tirion repairs. DawnOps verifies. A human decides.**

Built for the [WeMakeDevs Night Shift Hackathon](https://www.wemakedevs.org/hackathons/nightshift) (17-23 Dec 2026 IST). Apache-2.0.

![DawnOps Night Shift Control Center](docs/screenshots/01-control-center.png)

---

## The problem

Software regressions do not care whether the team is awake. Coding agents can write a fix at 3 a.m., but a fix written by a model is only a claim. If the same agent that wrote the patch also says "tests pass", you have learned nothing.

## What DawnOps does

```
Regression ─► Omega-supervised run ─► deterministic investigation ─► Tirion repair (UNTRUSTED)
          ─► patch policy ─► candidate freeze ─► independent verification ─► quality gate
          ─► AWAITING_REVIEW ─► human approves or rejects
```

![Architecture](docs/architecture.svg)

## Why this is different: the AI patch is untrusted by default

| Layer | Who owns it | What it does |
|---|---|---|
| Repair | **Tirion** (under **Omega** supervision) | Proposes a bounded change in a disposable copy of the code |
| Patch policy | DawnOps (deterministic) | Allowed paths only, size caps, no test/config edits, protected assets re-hashed |
| Candidate freeze | DawnOps | Exact identity (pre-tree, post-tree, patch digest); frozen private copy |
| Independent verification | DawnOps | A fresh process re-runs a trusted regression check **and** a broader 16-case suite; proves the candidate did not change underneath |
| Quality gate | SonarQube analysis bound to the exact analysed SHA | `UNAVAILABLE` never becomes `PASS` |
| Decision | A human | `approveVerified` re-freezes the exact candidate immediately before the approval is recorded |

Machine checks never promote a patch to "trusted". Only a human decision does, and approval means only that the exact verified candidate was approved: nothing is merged or deployed.

## Demo

- **Judge view (static, read-only):** **<https://baggashivansh.github.io/dawnops-night-shift/>** — the Control Center and Morning Report generated from the real canonical run (source: [`site/`](site/)). View only: approval exists solely in the local loopback `dawnops serve`.
- **Video:** link placeholder (script: [`VIDEO_SCRIPT.md`](VIDEO_SCRIPT.md)).
- **Run it yourself:** see [Run locally](#run-locally).

| | |
|---|---|
| ![AI patch UNTRUSTED](docs/screenshots/02-untrusted-patch.png) | ![Verification](docs/screenshots/03-verification-pass.png) |
| ![Negative control](docs/screenshots/04-negative-control.png) | ![Morning Report](docs/screenshots/05-morning-report.png) |
| ![AWAITING_REVIEW / human decision](docs/screenshots/06-awaiting-review.png) | |

## Canonical run (real numbers, recorded in `evidence/m4/canonical-run/`)

A real Omega -> Tirion run on a synthetic checkout service with a seeded bug:

| Fact | Value |
|---|---|
| Incident | checkout total regression: **expected 9720, observed 9800** (and 5252 / 5340) |
| Repair | Tirion, **1 file / 1 line** (`natural(subtotalCents * 8)` -> `natural(taxable * 8)`) |
| Patch policy | PASS |
| Regression check `checkout-total-v1` | **4 / 4** PASS |
| Independent suite `checkout-suite-v1` | **16 / 16** PASS |
| Candidate integrity | unchanged during verification |
| Detected -> verified | **19.9 s** (whole run 20.1 s) |
| Static analysis | SonarQube Community Build (local), analysed SHA bound; Vortex **UNAVAILABLE** |
| Final state | **`AWAITING_REVIEW`** (the canonical run was never approved) |

## Negative control: "the original test is green" is not enough

A hand-made controlled example (not model output, not the canonical run): a patch fixes the target test but changes rounding on the tax line.

| Check | Result |
|---|---|
| Regression check | **4 / 4 PASS** |
| Independent suite | **14 / 16 FAIL** |
| DawnOps verdict | **REJECTED** (`SUITE_FAILED`) |

Other controls in `evidence/m4/negative-controls/`: unfixed candidate (2/4), comment-only change, candidate mutated after identity binding (`CANDIDATE_CHANGED`), a replaced trusted check (`CHECK_REPLACED`).

## Omega + Tirion, precisely

- **Omega** (`@future-agi/omega` 1.3.0) is the runtime: workflow, checkpoints, crash recovery and supervision of the worker. DawnOps uses it as an autonomous orchestrator, not only as a library import. Omega needs no model of its own here.
- **Tirion** (0.4.0.980, ChatGPT subscription) performs the repair inside a bounded disposable workspace with a task contract and a wall-clock limit.
- **DawnOps** is the independent trust layer: ledger, patch policy, freeze, verification, quality gate, report, approval. It never accepts the worker's own claim of success.

Omega and Tirion runs are recorded exactly as observed, including runs that Omega reported as `failed` while the files on disk were valid (`evidence/m*/receipts`).

## Safety

Human approval (bound to candidate + evidence digest, candidate re-frozen first) · patch policy · exact candidate identity · independent verification in a fresh bounded process with an empty environment · fail-closed semantics (unavailable, timed out, malformed or changed means `blocked`, never pass) · append-only event ledger, `SUCCEEDED` unreachable without a recorded human decision · static report, escaped output, no scripts. Details: [SECURITY.md](SECURITY.md).

## Run locally

Requirements: Node.js 22 (`.nvmrc`), npm, git. Real mode additionally needs Omega CLI 1.3.0, Tirion 0.4.0.980 and a linked ChatGPT subscription; replay mode needs neither.

```bash
npm ci
npm run demo:replay                 # DETERMINISTIC REPLAY, ~2 s: replays the captured real Tirion candidate, re-executes everything downstream
npm run demo                        # REAL NIGHT WATCH, ~25 s: real Omega -> Tirion repair, then independent verification
npm run serve -- --dir .dawnops/demo/<run-id>    # live local Control Center with Approve / Reject (127.0.0.1 only)
npm run schedule -- --at 23:00      # wait until the next 23:00 local time, then run unattended (add --mode replay, --dry-run)
npm test                            # unit tests
```

`demo` stops at `AWAITING_REVIEW` and never approves. **Replay is not a new autonomous repair**: the worker record says `replayed`, and the Control Center labels the run `DETERMINISTIC REPLAY`. Everything except the Tirion step is executed for real.

## Evidence

Everything is committed and sanitized under [`evidence/`](evidence/README.md): `m0` foundation and Omega/Tirion spikes · `m1` run model, ledger, stub workflow · `m2` deterministic investigator · `m3` bounded repair and patch policy · `m4` independent verification, the canonical run and negative controls · `m5` quality gate, hardened approval, Morning Report · `final` competition-release verification. Failures are kept (`failed` Omega receipts, flaky-under-load tests, unavailable Vortex). Which files were written by Tirion and which by Cursor is recorded in [`progress.md`](progress.md); Cursor output is never represented as Tirion output.

## Limitations (honest)

- **Controlled first-party targets only.** The worker is not a sandbox for arbitrary code; network access is not denied; the worker can reach the linked ChatGPT credential. Do not point DawnOps at anything but disposable, authorised, synthetic targets.
- **Local, not a service.** The competition build runs on one host. For a scheduled run the machine must be powered on and awake. DawnOps is not an always-on cloud SaaS.
- **Approver identity is attested, not authenticated.** The ledger is append-only but not tamper-evident.
- **Sonar:** the result shown is from a **local SonarQube Community Build** with a stricter overall-code gate, not SonarQube Cloud (see `evidence/final/README.md` for current status). `test/**` is not scanned (scanner bridge crashed; cause unknown). Result files are unsigned.
- **Vortex is unavailable** (disabled); it is shown as `UNAVAILABLE`, never as a pass.
- **Load-sensitive tests:** the full suite passed 373/373 on a quiet machine, but under heavy host load several older process/timing tests have intermittently failed (the set varies between runs; the M5 tests were stable; load causation is suspected, not proven).
- No ≥6 h unattended run log exists yet; the scheduler proves a run can start unattended, not endurance.

## Future

Tech Debt Night Crew and PR Babysitter (other night-shift jobs on the same trust layer), authenticated approvers and signed analysis results, tamper-evident ledger, network-isolated workers, SonarQube Cloud gate on the default branch.

## Tools used

**Omega** 1.3.0 (orchestration) · **Tirion** 0.4.0.980 (primary build tool and repair worker, ChatGPT Plus) · **SonarQube** Community Build 26.12 (local analysis) · **Cursor** (auxiliary: review, verification, evidence, docs and harnesses; recorded in `progress.md`). No Google Gemini, no purchased API credits, no scripted/echo models as repair evidence.

## More

[ARCHITECTURE.md](ARCHITECTURE.md) · [SECURITY.md](SECURITY.md) · [FLOW.md](FLOW.md) · [AGENTS.md](AGENTS.md) · [progress.md](progress.md) · [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md) · [LICENSE](LICENSE)
