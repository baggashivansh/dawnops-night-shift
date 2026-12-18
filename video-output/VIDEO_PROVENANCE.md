# DawnOps video provenance

The video combines signed-out browser captures, recorded repository evidence and editorial visualizations of that evidence. No new repair, scheduler interruption or six-hour run was performed for this video. Historical views are labeled. Tool activity is reproduced from the recorded activity list, without simulated terminal footage.

| Time | Scene and claim | Authentic source |
|---|---|---|
| 00:00–00:12 | Control Center and night-shift hook | Browser capture of `site/index.html` |
| 00:12–00:20 | Checkout expected 9720¢, observed 9800¢ | `evidence/m4/canonical-run/morning-summary.json`, incident failing cases |
| 00:20–00:30 | Investigation and implementation handoff | `evidence/m4/canonical-run/run-summary.json`, eventSequence |
| 00:30–00:39 | Omega succeeded; Tirion completed, four tool calls | `evidence/m4/canonical-run/attempt-1/candidate.json`, worker record |
| 00:39–00:47 | Historical Tirion tool activity for the run model | `evidence/m1/tirion-receipts/t1-a2.tirion-activity.txt` and matching receipt; separate session from the checkout repair |
| 00:47–00:55 | One file, one logical line replaced; untrusted patch | `evidence/m4/canonical-run/attempt-1/candidate.json`, policy.diff and changes (+1/−1) |
| 00:55–01:15 | Controlled hand-made candidate: 4/4 regression, 14/16 suite, SUITE_FAILED | `evidence/m4/negative-controls/m4-negative-controls.json`, D-fixes-target-but-breaks-rounding. Rejection is the verifier verdict, shown in the Control Center |
| 01:15–01:25 | Genuine candidate 4/4, 16/16, unchanged | `evidence/m4/canonical-run/verification.json`, facts and freeze |
| 01:25–01:47 | Historical scheduler SIGTERM, exit 143, plan preserved, restart, later real Night Watch | `evidence/final/long-run/timeline.jsonl`, `plan.json`, `scheduler-sched-1.log`, `scheduler-sched-2-resumed.log`, and `README.md`. Interruption occurred while waiting, before a run directory existed. The saved schedule was used to restart the scheduler. |
| 01:47–02:07 | 6 h 05 m 22 s unattended operation, 14 heartbeats, real Omega → Tirion, AWAITING_REVIEW, no auto-approval | `evidence/final/long-run/README.md`, `heartbeat.jsonl`, `timeline.jsonl`, `real-night-watch/morning-summary.json`. Window includes idle time and a separately labeled replay. Tirion did not code continuously. |
| 02:07–02:25 | Public Cloud gate PASS, A/A/A, zero open issues, zero hotspots, 100% hotspots reviewed | Signed-out browser capture of [SonarQube Cloud](https://sonarcloud.io/project/overview?id=baggashivansh_dawnops-night-shift). Public API `api/qualitygates/project_status`, `api/measures/component`, and `api/project_analyses/search` for project `baggashivansh_dawnops-night-shift`, branch main. Analysis `94e303d1-2d0d-499b-af25-d3214e5c4306`, 2026-12-18 09:57:37 UTC, revision `5f334150ff149d49cd04d667e8277209da0e6282`. Default Sonar way per owner; gate response OK. |
| 02:25–02:40 | Morning Report, human decision boundary | Browser capture of `site/morning-report.html`; `evidence/m4/canonical-run/morning-summary.json`, `evidence/m5/README.md` |
| 02:40–02:50 | Trust architecture and closing | `site/architecture.svg`, `README.md` |

The Cloud result concerns the main source revision. The canonical candidate's separately recorded local Sonar analysis is a different result. The video does not claim a Cloud analysis of that candidate.

Narration uses the local macOS Samantha system voice. Captions are burned into the picture. No music, synthetic process output, human interaction, upload or deployment was used.
