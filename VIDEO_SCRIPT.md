# DawnOps: 2:50 demo video script

Target length 150-180 s (about 400 spoken words at a calm pace). Every number below is on screen in the real Control Center / Morning Report; none is rounded up. Do not record until the owner authorises it.

**One sentence to land:** AI writes the fix. DawnOps decides whether the fix deserves trust.

## Before recording (checklist)

1. Quiet machine (the full test suite and the timing tests are load-sensitive; close Docker workloads you do not need).
2. `npm run demo` (REAL NIGHT WATCH, needs Omega + Tirion + the linked ChatGPT subscription) in one terminal pane so the run can be shown live (20-40 s), **or** use the captured canonical run on the static site if you prefer a zero-risk take. If you use `npm run demo:replay`, say "replay of a captured real Tirion repair" on camera; never present replay as a fresh autonomous repair.
3. `npm run serve -- --dir <printed out dir>` and open the printed `http://127.0.0.1:<port>` URL for the live approval take. Browser at 1440x900, zoom 100 %, dark mode, notifications off.
4. Open `docs/architecture.svg` in a second tab and `evidence/` in the editor for the final shot.
5. Do not approve the canonical evidence run. If you show an approval, use the demo run you just created.

## Script

| Time | On screen | Voice-over |
|---|---|---|
| 0:00-0:15 | Black, then the Control Center top bar and the line "Your engineering team went home. DawnOps didn't." | "Your engineering team went home. DawnOps didn't. Software regressions do not wait for the morning, so DawnOps is an autonomous night shift: it watches, repairs, and then refuses to trust its own repair." |
| 0:15-0:35 | Terminal: `npm run demo` starts; stage lines scroll. Cut to the Incident card: Expected 9720, Observed 9800. | "A checkout total regression appears after hours. The trusted check reproduces it deterministically: the total should be nine thousand seven hundred twenty cents, and it is nine thousand eight hundred." |
| 0:35-1:00 | Lifecycle stepper: DETECTED, INVESTIGATED, REPAIR GENERATED lighting up. Repair card: Tirion, 1 file, 1 line, the diff. | "Omega supervises the response. Tirion gets a bounded repair task in a disposable copy of the code, with a watchdog on the clock. It changes one line in one file." |
| 1:00-1:30 | The AI PATCH TRUST MODEL card: "AI-GENERATED PATCH / UNTRUSTED". Checks reveal one by one: Patch Policy PASS, Regression 4/4, Independent Suite 16/16, Candidate Integrity UNCHANGED. | "Here is the point of DawnOps: an AI-generated patch is untrusted by default. Our own policy checks the diff. The candidate is frozen and given an exact identity. A fresh process re-runs the regression check and a broader, independent suite. Then it proves the candidate did not change underneath it." |
| 1:30-1:50 | Same card, bottom: Sonar PASS (name the tool as shown on screen), Vortex UNAVAILABLE, Human Review REQUIRED. | "Static analysis is bound to the exact commit it analysed. Vortex is unavailable in this build and we show it as unavailable, never as a pass. Machine checks never promote the patch. Only a human can." |
| 1:50-2:10 | Negative-control card: Regression 4/4 PASS, Independent suite 14/16 FAIL, REJECTED. Caption on screen: "controlled negative example, not the canonical run". | "And here is why the independent suite exists. This is a controlled example, a hand-made patch that fixes the target test and quietly breaks rounding. The original check is green, four of four. The broader suite is not: fourteen of sixteen. DawnOps rejects it. Making the original test green is not sufficient." |
| 2:10-2:30 | Click "View Morning Report", scroll slowly past status, timeline, diff. Return to the decision panel: binding table, then (optional) click APPROVE VERIFIED PATCH on the demo run. | "In the morning, there is one page: what happened, what was changed, what was verified, and exactly which candidate a human is being asked to approve. Approval is bound to that candidate and its evidence, and the candidate is re-frozen the instant before it is recorded. Nothing is merged and nothing is deployed." |
| 2:30-2:50 | `docs/architecture.svg`, then the `evidence/` folder (m0 to m5, final). End card with the repo URL. | "Omega orchestrates, Tirion repairs, DawnOps verifies, and a human decides. Every number you saw is in the evidence folder, including the failures. AI writes the fix. DawnOps decides whether the fix deserves trust." |

## Lines to avoid

- "Fully autonomous in production", "always-on cloud", "unhackable", "secure sandbox". The competition build runs locally on a host that must stay awake; the worker is not network-isolated; the targets are controlled first-party synthetic code.
- Claiming Vortex or SonarQube Cloud results. State what the screen says.
- Calling the replay mode a live repair.

## Optional 20-second cut (social)

0:00 "Your engineering team went home. DawnOps didn't." 0:04 expected 9720 / observed 9800. 0:09 UNTRUSTED -> checks -> Human Review REQUIRED. 0:14 14/16 FAIL -> REJECTED. 0:18 "AI writes the fix. DawnOps decides whether it deserves trust."
