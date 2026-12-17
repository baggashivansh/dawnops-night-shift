# spikes/

Throwaway M0 feasibility probes. **Not product code.** Authored by the Cursor cockpit (not by Tirion); the workers they launch are real Tirion/Omega processes.

| Spike | Question | Run |
|---|---|---|
| `omega-tirion/` | Can Omega supervise Tirion, with a minimal disposable HOME, and do failures stay visible? | `run-spike.sh [scratch]` (uses a few cents of ChatGPT-plan quota), `leak-scan.sh <scratch>` |
| `omega-resume/` | Does Omega 1.3.0 checkpoint/resume survive SIGKILL + restart? | `cd spikes/omega-resume && npm ci --ignore-scripts && node spike.mjs` (negative control: `SPIKE_NEGATIVE_CONTROL=fresh-run node spike.mjs`) |

`run-tirion-task.sh` runs one prompt through Tirion under Omega with the tight minimal HOME (used for the M0 scaffold). Results and limits: `evidence/README.md` and `progress.md`.

These scripts read the operator's local Tirion credential files only to build leak-scan needles; values are never printed. Do not run them on machines you do not control.
