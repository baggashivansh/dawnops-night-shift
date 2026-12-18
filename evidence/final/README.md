# evidence/final — competition release

Base of release branch: `f3b1c8be879b7d1bd53bfc3b93c0f902ca07ad32` (accepted M5 on `main`).
Branch: `release-final`. Final Sonar source SHA: `6c37973a447b286767f053272e3864086c67e3e5`.

This folder is concise on purpose. Prior milestones stay under `evidence/m0`–`evidence/m5`.

## What this proves

| Claim | Evidence |
|---|---|
| Night Shift Control Center (static + live) | `../site/` (committed at repo root), `screenshots/`, `proofs/approval-live.txt` |
| AI patch remains UNTRUSTED until human approval | screenshots 02/06; Control Center trust model |
| Negative control (4/4 PASS, 14/16 FAIL → REJECTED) | screenshot 04; data from `evidence/m4/negative-controls/` |
| Morning Report integrated | `site/morning-report.html`; screenshot 05 |
| One-command demo (real + replay) | CLI `npm run demo` / `demo:replay`; receipts f-j2a |
| Scheduler (`dawnops schedule --at HH:MM`) | `proofs/scheduler.txt` |
| Live approve/reject through `approveVerified` | `proofs/approval-live.txt` |
| Sonar (local Community Build) clean on release SHA | `sonar/`, `proofs/sonar-status.txt`; Cloud NOT done |
| Vortex unavailable | `evidence/m5/vortex/vortex.json` unchanged |
| Quality gate READY_FOR_REVIEW | `quality-gate.json` (overall=READY_FOR_REVIEW, sha=e16f24b3b0df…) |
| Tirion authored product code J1/J2a/J2b/J2c | `receipts/`, `prompts/` |

## Attribution

- **Tirion** (Omega-supervised): Control Center, demo pipeline/replay, scheduler, live server, S5337/S5332 fixes (`src/control/**`, `src/demo/**`, `src/schedule/**`, `src/cli/**` product paths, tests).
- **Cursor**: docs (`README`, `VIDEO_SCRIPT.md`, `docs/architecture.svg`), npm script wiring, Sonar harness reuse, evidence assembly, screenshots, verification, review. Not represented as Tirion.

## Public deployment (view only)

- URL: <https://baggashivansh.github.io/dawnops-night-shift/>
- Mechanism: GitHub Pages, source "GitHub Actions"; `.github/workflows/pages.yml` uploads `site/` unchanged (no build, no secrets, `contents: read`).
- Deployed commit: `d3f6c4021695110c885f4e08e616ec0e8023b026` (site content identical to release `b90f294`); run `50214538801` succeeded.
- Read-only check: `index.html`, `morning-report.html`, `architecture.svg`, both JSON files return 200; served `index.html` is byte-identical to `site/index.html`; 0 `<form>`, 0 `<script>`, CSP `form-action 'none'`, APPROVE/REJECT buttons rendered `disabled`; `POST /`, `POST|PUT|DELETE /approve` return 405. No `dawnops serve`, Omega, Tirion, Sonar, scheduler or localhost service is exposed.
- Content check: AWAITING REVIEW, expected 9720 / observed 9800, UNTRUSTED UNTIL HUMAN-APPROVED, lifecycle ending at HUMAN REVIEW (current), regression 4/4 PASS, suite 16/16 PASS, Sonar Community Build PASS, negative control 4/4 PASS + 14/16 FAIL → REJECTED, Morning Report link, architecture visual.
- Rendering: desktop 1440 px correct (headless Chrome). Mobile 390 px: layout stacks and is readable, but the hero heading overflows horizontally (clipped); not fixed because it requires a product CSS change.

## Honest limitations

Controlled first-party fixture only · host must stay awake for schedule · network isolation incomplete · Vortex unavailable · approver identity attested not authenticated · load-sensitive process/timing tests under high host load · local Sonar unless Cloud configured · `test/**` not Sonar-scanned · no ≥6 h unattended run evidence yet · video not recorded (owner authorization required) · GitHub Pages not enabled by default.
