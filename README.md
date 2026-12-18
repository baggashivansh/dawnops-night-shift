<h1 align="center">DawnOps</h1>

<p align="center"><b>Your engineering team went home. DawnOps didn't.</b></p>

<p align="center">The autonomous night shift for software teams.<br>
AI writes the fix. DawnOps decides whether the fix deserves trust.</p>

<p align="center">
  <a href="#demo"><b>Watch Demo</b></a> &nbsp;·&nbsp;
  <a href="https://baggashivansh.github.io/dawnops-night-shift/"><b>Live Control Center</b></a> &nbsp;·&nbsp;
  <a href="https://sonarcloud.io/project/overview?id=baggashivansh_dawnops-night-shift"><b>SonarQube Cloud</b></a> &nbsp;·&nbsp;
  <a href="#architecture"><b>Architecture</b></a> &nbsp;·&nbsp;
  <a href="#evidence"><b>Evidence</b></a>
</p>

<p align="center">
  <img src="docs/media/control-center-hero.png" alt="DawnOps Control Center for the canonical run: Night Shift, Awaiting Review. Expected 9720, observed 9800. Tirion, 1 file, 1 line. Regression 4/4, suite 16/16." width="900">
  <br><sub>The canonical run in the Control Center. Tirion fixed the bug, every machine check passed, and the patch is still marked untrusted until a human decides.</sub>
</p>

Built for the [WeMakeDevs Night Shift Hackathon](https://www.wemakedevs.org/hackathons/nightshift), 17–23 Dec 2026. Apache-2.0.

---

## What is DawnOps?

The team goes home. Overnight, a checkout regression shows up: the total should be 9720 cents and it comes out as 9800.

DawnOps picks it up. It reproduces the failure with a trusted check. **Omega** supervises the run, and **Tirion** writes a repair in a disposable copy of the code.

Then DawnOps does the part most demos skip. It does not trust the repair. It checks the patch against policy, freezes the exact candidate, verifies it in a separate process, checks code quality and records the evidence.

Then it stops and waits for a human.

**Omega supervises. Tirion repairs. DawnOps verifies. A human decides.**

## Why this exists

Most AI coding demos stop when the test turns green.

DawnOps starts asking questions there. A coding agent can make a failing test pass and still break something next to it. If the same agent that wrote the patch also reports "tests pass", you have learned very little.

So DawnOps is built around verification and trust boundaries, not autonomous merging.

## Green is not enough

We wrote a candidate by hand that fixes the target test but changes rounding on the tax line. It is a controlled example, not model output and not the canonical run.

<table>
<tr>
<th width="50%">Negative control</th>
<th width="50%">Canonical candidate (Tirion)</th>
</tr>
<tr>
<td>

| Check | Result |
|---|---|
| Target regression | **4/4 PASS** |
| Independent suite | **14/16 FAIL** |
| Decision | **REJECTED** (`SUITE_FAILED`) |

</td>
<td>

| Check | Result |
|---|---|
| Regression | **4/4 PASS** |
| Independent suite | **16/16 PASS** |
| Candidate integrity | unchanged |
| State | **`AWAITING_REVIEW`** |

</td>
</tr>
</table>

The target test passed. The broader system was still broken. DawnOps rejected the patch.

That is the point.

<p align="center">
  <img src="docs/screenshots/04-negative-control.png" alt="Controlled negative example: regression check 4/4 PASS, independent suite 14/16 FAIL, REJECTED, SUITE_FAILED" width="900">
  <br><sub>Making the original test green is not sufficient. The verifier rejects the hand-made candidate.</sub>
</p>

`AWAITING_REVIEW` is not a success state. The workflow only reaches `SUCCEEDED` after a recorded human approval, and the canonical run was deliberately never approved.

The canonical repair: Tirion changed **1 file, 1 line** (`natural(subtotalCents * 8)` became `natural(taxable * 8)`), detection to verified took **19.9 s**, and a local SonarQube Community Build analysis bound to the candidate SHA passed. Other controls (unfixed candidate, comment-only change, candidate mutated after freeze, replaced trusted check) are in [`evidence/m4/negative-controls/`](evidence/m4/negative-controls/).

## Architecture

<p align="center">
  <img src="docs/architecture.svg" alt="DawnOps architecture: trigger and orchestration, untrusted Tirion zone, independent trust layer, awaiting human review" width="900">
</p>

```
Signal ─► Omega supervision ─► investigation ─► Tirion repair (untrusted)
       ─► patch policy ─► candidate freeze ─► independent verification
       ─► quality gate ─► evidence ─► AWAITING_REVIEW ─► human decision
```

| Layer | Owner | Job |
|---|---|---|
| Repair | Tirion, supervised by Omega | Bounded change in a disposable copy |
| Patch policy | DawnOps | Allowed paths, size caps, no test or config edits |
| Candidate freeze | DawnOps | Exact identity: pre-tree, post-tree, patch digest |
| Verification | DawnOps | Fresh process, trusted regression check plus a 16-case suite |
| Quality gate | DawnOps | Sonar result bound to the analysed SHA. `UNAVAILABLE` never becomes `PASS` |
| Decision | A human | Approval re-freezes the exact candidate first |

More detail: [ARCHITECTURE.md](ARCHITECTURE.md) · [FLOW.md](FLOW.md).

## Six hours. Unattended.

DawnOps ran on its own for **6 h 05 m 22 s** of real wall-clock time.

- **14 heartbeats**, roughly every 30 minutes
- **A real Omega → Tirion Night Watch**: regression 4/4, suite 16/16, stopped at `AWAITING_REVIEW`
- **A controlled interruption** of the scheduler, followed by a durable recovery
- **A labelled deterministic replay** later in the window
- **No automatic approval**: `humanApproved: false` at the end

Tirion did not code for six hours. The window includes idle waiting, the real repair (about 12.5 minutes of Tirion work) and the replay. What ran unattended for 6 h 05 m was DawnOps.

Evidence: [`long-run/README.md`](evidence/final/long-run/README.md) · [`heartbeat.jsonl`](evidence/final/long-run/heartbeat.jsonl) · [`timeline.jsonl`](evidence/final/long-run/timeline.jsonl) · [`real-night-watch/`](evidence/final/long-run/real-night-watch/)

## Pull the plug

We killed the scheduler on purpose while it was waiting for its run.

1. The scheduler was waiting for the planned real Night Watch.
2. `SIGTERM` was sent to it. It exited with code **143**.
3. The schedule had already been saved in a durable `plan.json`. No run directory existed yet.
4. A new scheduler was started from the saved plan one second later.
5. At the planned time the real Night Watch ran and finished at `AWAITING_REVIEW`.

Evidence: [`scheduler-sched-1.log`](evidence/final/long-run/scheduler-sched-1.log) · [`scheduler-sched-2-resumed.log`](evidence/final/long-run/scheduler-sched-2-resumed.log) · [`plan.json`](evidence/final/long-run/plan.json)

## SonarQube Cloud

| Quality Gate | Security | Reliability | Maintainability | Open issues | Security hotspots |
|:---:|:---:|:---:|:---:|:---:|:---:|
| **PASS** | **A** | **A** | **A** | **0** | **0** |

[Open the public SonarQube Cloud dashboard →](https://sonarcloud.io/project/overview?id=baggashivansh_dawnops-night-shift)

This is the default "Sonar way" gate on `main`, analysed at revision `5f33415`. The scope is set in [`.sonarcloud.properties`](.sonarcloud.properties): product code in `src/` is analysed as source, and `test/` is classified as tests. Evidence, spikes, fixtures, docs and the generated site are not part of the Cloud analysis. The canonical candidate was checked separately by a local SonarQube Community Build.

## The human stays in charge

DawnOps does **not** merge or deploy a generated patch.

Even after every check passes, the canonical run stops at **`AWAITING_REVIEW`**. A person approves or rejects it. Approval is bound to the exact candidate and evidence digest, and the candidate is re-frozen right before the decision is recorded. Approving still merges nothing.

<p align="center">
  <img src="docs/screenshots/06-awaiting-review.png" alt="Human decision panel: candidate identity, evidence digest, verification PASS, quality READY_FOR_REVIEW, approve and reject buttons" width="900">
  <br><sub>The human decision panel. Approve and Reject only work in the local loopback server. The public site is view only.</sub>
</p>

## Demo

<!-- OWNER: replace DEMO_VIDEO_URL below with the public URL of video-output/dawnops-hackathon-final.mp4 (e.g. YouTube unlisted). -->
**▶ Watch the 2:50 demo: `DEMO_VIDEO_URL` (link pending)**

<p align="center">
  <img src="docs/media/demo-contact-sheet.png" alt="Nine frames from the final DawnOps demo video, from the Control Center hook to the architecture close" width="900">
  <br><sub>Frames from the final 2:50 video (1080p, narrated, captioned).</sub>
</p>

The video covers the Tirion repair under Omega supervision, the negative control, independent verification, the pull-the-plug recovery, the six-hour evidence, SonarQube Cloud and the Morning Report. It replays recorded evidence. No new repair or experiment was run for it.

You can also browse the **[live Control Center](https://baggashivansh.github.io/dawnops-night-shift/)** and the **[Morning Report](https://baggashivansh.github.io/dawnops-night-shift/morning-report.html)**, generated from the real canonical run.

## Run it

Requirements: Node.js 22 (see `.nvmrc`), npm and git. Real mode also needs Omega CLI 1.3.0, Tirion 0.4.0.980 and a linked ChatGPT subscription. Replay mode needs neither.

```bash
npm ci
npm test                                          # unit tests
npm run demo:replay                               # DETERMINISTIC REPLAY, about 2 s
npm run demo                                      # REAL NIGHT WATCH, real Omega → Tirion repair
npm run serve -- --dir .dawnops/demo/<run-id>     # local Control Center with Approve / Reject (127.0.0.1 only)
npm run schedule -- --at 23:00                    # wait for 23:00 local time, then run unattended (--mode replay, --dry-run)
```

`demo` always stops at `AWAITING_REVIEW`. Replay re-runs everything except the Tirion step, which uses the captured real candidate, and it is labelled `DETERMINISTIC REPLAY` everywhere.

## Evidence

All evidence is sanitized and committed under [`evidence/`](evidence/README.md). The important pieces:

| What | Where |
|---|---|
| Canonical run | [`evidence/m4/canonical-run/`](evidence/m4/canonical-run/) |
| Negative controls | [`m4-negative-controls.json`](evidence/m4/negative-controls/m4-negative-controls.json) |
| Six-hour unattended run | [`evidence/final/long-run/`](evidence/final/long-run/README.md) |
| Quality gate, approval, Morning Report | [`evidence/m5/`](evidence/m5/README.md) |
| Release verification | [`evidence/final/`](evidence/final/README.md) |
| Who wrote what (Tirion or Cursor) | [`progress.md`](progress.md) |

Failures are kept rather than hidden, including `failed` Omega receipts, flaky tests under load and the unavailable Vortex.

## Tech

Node.js 22 and TypeScript (strict). **Omega** 1.3.0 runs the workflow: checkpoints, recovery and worker supervision, without a model of its own. **Tirion** 0.4.0.980 on ChatGPT Plus is the repair worker and the primary build tool. **SonarQube Cloud** gates `main`, and a local SonarQube Community Build checks candidates. **GitHub Pages** hosts the static Control Center.

Cursor was used as an auxiliary tool for review, harnesses, evidence and docs. Its work is recorded in `progress.md` and is never presented as Tirion output. No Google Gemini, no purchased API credits.

## Limitations

- **Controlled targets only.** The worker is not a sandbox for arbitrary code. Network access is not denied, and the worker can reach the linked ChatGPT credential. Use only disposable, synthetic targets.
- **Local, not a service.** Everything runs on one machine, which must be on and awake for a scheduled run.
- **Approver identity is attested, not authenticated.** The ledger is append-only but not tamper-evident.
- **Two Sonar results.** The Cloud gate covers the `main` source. The canonical candidate's result comes from a local Community Build. Local result files are unsigned.
- **Vortex is unavailable.** It is shown as `UNAVAILABLE`, never as a pass.
- **Load-sensitive tests.** The suite passes (397/397), but under heavy host load a few older timing tests have failed intermittently.
- **One controlled run, not endurance at scale.** The six-hour run is a single run on a first-party fixture.

## Next

Other night-shift jobs on the same trust layer (tech debt, PR babysitting), authenticated approvers, signed analysis results, a tamper-evident ledger and network-isolated workers.

---

<p align="center">
<a href="ARCHITECTURE.md">Architecture</a> · <a href="SECURITY.md">Security</a> · <a href="FLOW.md">Flow</a> · <a href="AGENTS.md">Agents</a> · <a href="progress.md">Progress</a> · <a href="VIDEO_SCRIPT.md">Video script</a> · <a href="LICENSE">License</a>
</p>
