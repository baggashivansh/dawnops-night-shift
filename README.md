# DawnOps

### The Autonomous Night Shift for Software Teams

> **Developers go home. Engineering problems do not.**

DawnOps supervises bounded overnight engineering work, delegates repairs to a coding worker, independently verifies the result, and prepares auditable evidence for human review in the morning.

You wake up to a reviewed, reproducible engineering result — not an unexplained AI-generated commit.

**Omega supervises. Tirion codes. Deterministic software decides. A human accepts.**

Built for the [WeMakeDevs Night Shift Hackathon](https://www.wemakedevs.org/hackathons/nightshift) (event window 17–23 Dec 2026 IST).

---

## Status (read this first)

DawnOps is **early**. Nothing below is claimed beyond what `progress.md` evidences.

| Area | Status |
|---|---|
| Repository foundation, license, architecture, security policy | **Implemented** (M0) |
| `doctor` capability/preflight report (no secrets printed) | **Implemented** (M0) |
| Omega ⇄ Tirion supervision and Omega checkpoint/resume feasibility | **Experimental** — spike results in `progress.md` / `evidence/` |
| Run lifecycle state machine, durable JSONL run ledger, stub Omega workflow with SIGKILL recovery tests | **Implemented** (M1; stubs only, no repair; see `evidence/m1/`) |
| Regression Night Watch: deterministic investigation on a synthetic fixture (broken => ISSUE => PLANNED, clean => CLEAN, infra failure => BLOCKED) | **Implemented** (M2; detection only; see `evidence/m2/`) |
| Bounded repair: Omega supervises a real Tirion worker in an isolated candidate copy; deterministic patch policy; candidate identity; run advances to `VERIFYING` | **Implemented** (M3; see `evidence/m3/`) |
| Independent verification of the exact candidate (frozen copy, regression check + 16-case suite, post-run integrity check, evidence bound to candidate) -> `AWAITING_REVIEW` | **Implemented** (M4; see `evidence/m4/`; human approval still required) |
| Hardened human approval (candidate re-frozen immediately before the ledger append), committed trusted-check manifest | **Implemented** (M5; library function, no CLI; see `evidence/m5/`) |
| Quality gate: real SonarQube analysis bound to the analysed SHA (local Community Build, stricter overall-code gate) + optional Vortex -> `READY_FOR_REVIEW`/`BLOCKED` | **Implemented** (M5; local mode, `test/**` not scanned; Vortex UNAVAILABLE; the event SonarQube Cloud gate is not done) |
| Static deterministic Morning Report from the canonical evidence | **Implemented** (M5; `evidence/m5/report/morning-report.html`) |
| Human approval CLI / interactive UI | Planned |
| Scheduled ≥6 h unattended operation | Planned |
| Tech Debt Night Crew, PR Babysitter | Not started (deferred until the first slice works end to end) |

M2 detects a seeded regression in a synthetic fixture; M3 hands it to a bounded Tirion repair worker (supervised by Omega) in an isolated candidate copy and inspects the diff with a deterministic policy gate; M4 independently re-verifies the exact candidate in a fresh bounded process (regression check plus a broader trusted suite, with a before/after integrity check) and stops at `AWAITING_REVIEW`. M5 adds a deterministic quality gate (real Sonar analysis bound to the analysed SHA; Vortex honestly UNAVAILABLE), a hardened approval path and a static Morning Report generated from the recorded evidence. `SUCCEEDED` still requires a recorded human approval; the canonical run was not approved. The plan stage is still a labelled stub. **M3 repair execution is safe only for controlled first-party/demo targets; it is not a sandbox for arbitrary code.** Do not run DawnOps against anything but disposable, authorized, synthetic targets.

## How it works (design)

```
Regression signal → DawnOps run → Omega supervisor → deterministic investigation
 → plan/policy → Tirion repair worker → candidate patch → patch policy gate
 → independent tests (+ Sonar/Vortex later) → evidence bundle
 → AWAITING_REVIEW → human decision → SUCCEEDED | REJECTED
```

Lifecycle: `QUEUED → INVESTIGATING → PLANNED → IMPLEMENTING → VERIFYING → AWAITING_REVIEW → SUCCEEDED`, with `CLEAN`, `ESCALATED`, `BLOCKED`, `FAILED`, `REJECTED`, `CANCELLED` as exits.

The key boundary: **`AWAITING_REVIEW`** means DawnOps believes the candidate is safe based on deterministic verification. **`SUCCEEDED`** means a human accepted it. DawnOps never reaches `SUCCEEDED` on its own, never merges, never deploys.

Principles: human review before final actions · fail closed when tooling, auth, quota or verification is unavailable · never silently claim success · every action observable · every run leaves durable evidence · minimal privileges · deterministic checks over LLM judgment · minimal, reviewable changes.

Full design: [ARCHITECTURE.md](ARCHITECTURE.md). Controls: [SECURITY.md](SECURITY.md). Job-level execution and evidence contract: [FLOW.md](FLOW.md). Agent governance: [AGENTS.md](AGENTS.md). Journal and evidence log: [progress.md](progress.md).

## First workflow: Regression Night Watch (P0)

Input: an explicitly authorized synthetic target, immutable baseline and candidate SHAs, an owner-authored scenario manifest, and a bounded run policy. Output: evidence-linked PASS/FAIL/UNKNOWN per scenario, a candidate patch for eligible defects, and a morning recommendation (`BLOCK`, `REVIEW_REQUIRED`, or `READY_FOR_HUMAN_REVIEW`). Initial target: a small deterministic Node/TypeScript service with a seeded, explicitly labelled defect. No production access, no employer or customer code.

## Tools used

- **Omega** (`@future-agi/omega` CLI 1.3.0; library pins 1.3.0) — orchestration, checkpoints, supervision.
- **Tirion** (0.4.0.980, ChatGPT subscription) — coding/repair worker and primary build tool for scored implementation.
- **SonarQube / Vortex** — quality gate. M5 used a local ephemeral SonarQube Community Build (real analysis, SHA-bound); the event's SonarQube Cloud project is not yet created (owner action); Vortex is `disabled` (UNAVAILABLE).
- **Cursor** (auxiliary only, per the event FAQ) — repository cockpit: planning documents, configuration, command execution, review and spike harnesses. Which files are Cursor-authored versus Tirion-authored is recorded honestly in `progress.md`; Cursor output is never represented as Tirion output. In M1 through M5 every file under `src/`, `test/` and `fixtures/` was authored by Tirion under Omega supervision (Cursor additionally wrote `spikes/m3-demo/*`, `spikes/m4-demo/*`, `spikes/m5-sonar/*`, `spikes/m5-demo/*` and `spikes/omega-tirion/watchdog.py`; see `evidence/m3/README.md`); Cursor wrote only the scope-check and mutation harnesses, prompts, the dependency pin, evidence and docs, and reviewed/verified (`evidence/m1/README.md`).

No Google Gemini. No purchased model API credits. No scripted/`echo` models as repair evidence.

## Getting started

Requirements: Node.js **22 LTS** (`.nvmrc`), npm, git. Optional for later milestones: Omega CLI 1.3.0, Tirion 0.4.0.980, `gh`.

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run doctor          # capability report; prints no credential values
```

`doctor` is the only implemented command today. Other commands in earlier planning notes (`start`, `status`, `resume`, `report`, `approve`) **do not exist yet**.

## Safety posture

Local-first. Single operator. Synthetic data only. Remote mutation disabled by default. See [SECURITY.md](SECURITY.md) for isolation, patch policy, budgets and fail-closed rules. Repository files, issues, logs and model output are treated as untrusted data.

## Hackathon context

Target scorecard: Tirion + SonarQube (25), Omega (25), Integration (20), Trust/usefulness (20), Demo (10). Requirements to satisfy: public repo, Apache-2.0, working README, SonarQube Cloud main-branch gate, a genuine ≥6 h unattended run with an actual interruption and resume, and a ≤180 s demo. None of the unattended-run, Sonar, or demo evidence exists yet.

Schedule (IST): Dec 17 foundation + Omega/Tirion spikes · Dec 18 fixture + investigator · Dec 19–20 Tirion adapter, verifier, recovery matrix · Dec 21 first unattended run · Dec 22 fixes + demo · Dec 23 submission (internal target 18:00).

Submission checklist: [ ] public repo + license ✅ (this repo) [ ] README/setup [ ] Sonar main gate link [ ] timestamped ≥6 h run log [ ] recovery evidence [ ] ≤3 min video [ ] morning report [ ] submission receipt.

Sources: [event page](https://www.wemakedevs.org/hackathons/nightshift) · [rules](https://www.wemakedevs.org/hackathons/nightshift/rules) · [resources](https://www.wemakedevs.org/hackathons/nightshift/resources) · [Omega](https://github.com/future-agi/omega) · [Tirion](https://www.tirioncode.com/).

## License

Apache-2.0. See [LICENSE](LICENSE).
