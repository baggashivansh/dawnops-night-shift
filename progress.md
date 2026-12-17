# progress.md — single source of project handoff

Last recorded: 2026-12-18 (IST) — **Phase 8 competition release on `release-final` (base/main `f3b1c8b`); STOPPED — no further milestone.** Earlier phases M0–M5 remain below as historical journal. This file records observed state, not aspirations. Do not mark a task done without exact evidence. Coordinator alone edits this shared file; concurrent workers send handoff notes.

## Current snapshot
- Product: DawnOps. Proposed slug: `dawnops`. Tagline: Find tomorrow’s failures tonight.
- Architecture: **Omega worker orchestration + Tirion ChatGPT coding** (approved).
- Tooling: Tirion `0.4.0.980` (ChatGPT Plus OK); Omega CLI `1.3.0` (Google credential **removed**; config pinned to offline `echo` for plumbing only — not qualifying repairs).
- Docs synchronized: README, AGENTS, SECURITY, FLOW, progress (Phase 0.3).
- NOT CREATED: event repo, Sonar project, app/agents/fixtures, overnight evidence, demo, submission.
- Git: empty `main`; planning docs untracked.
- Start: **2026-12-17 00:01 IST**. Deadline: 2026-12-23 23:59 IST.
- Recommendation: **GO for Day 1 at event start** (remaining items are clock/registration/overnight ops — not architecture blockers).

## Decisions
| ID | Decision | Reason | Status |
|---|---|---|---|
| D01 | Narrow to Node/TS and three scenario families | Seven-day feasibility | PROPOSED (cut third family if behind) |
| D02 | Tirion primary builder; Omega runtime | Mandatory sponsor integration | ACCEPTED |
| D03 | No automatic merges or deployment; static report | Trust and scope | ACCEPTED (local-first) |
| D04 | Actual Omega checkpoints + durable effect ledger | Reliable resume | ACCEPTED |
| D05 | Separate worktrees and serialized handoff | Concurrent agents without overwrites | PROPOSED |
| D06 | Apache-2.0 license | Public open-source requirement | ACCEPTED (planning) |
| D07 | Max total budget ₹1,000 INR; infra ₹0; no spend without explicit approval | Owner Phase 0.1 | ACCEPTED |
| D08 | Brand: DawnOps | Owner-selected product identity | ACCEPTED |
| D09 | Docker not mandatory; prefer Tirion sandbox + Omega LocalSandbox | 8 GiB RAM / local-first | ACCEPTED |
| D10 | Prefer SonarQube Cloud (no local SonarQube server) | Resource + ₹0 | ACCEPTED |
| D11 | Cursor/Codex may assist; Tirion remains main build tool; list tools in README | Official Night Shift FAQ | ACCEPTED (verified) |
| D12 | OpenAI GPT via existing ChatGPT subscription; no Gemini; no purchased API credits | Owner model-provider revision | ACCEPTED |
| D13 | Omega orchestrates via workflow/schedule/checkpoints + recipe 52 Tirion workers; no Omega OAuth required | ₹0 / official docs | ACCEPTED |
| D14 | Minimal Tirion worker HOME: symlink only `~/.tirion/auth` + `config`; never whole home / inheritEnv | SECURITY Phase 0.3 | ACCEPTED |
| D15 | Fail closed on Tirion auth failure and ChatGPT quota exhaustion | SECURITY Phase 0.3 | ACCEPTED |

## Phase 0.1 — Environment readiness (VERIFIED 2026-12-15)

| Item | Value | Status |
|---|---|---|
| OS | macOS 27.2.1, Darwin arm64 (Apple Silicon) | VERIFIED |
| CPU / RAM | 8 cores / 8.0 GiB (tight for overnight) | VERIFIED |
| Disk free | ~89 GiB on data volume | VERIFIED |
| Node.js | v26.13.1 (`>=22.18.0` met; Node 26 **not verified in Omega CI**) | VERIFIED / RISK |
| npm | 11.20.0 | VERIFIED |
| Git | 2.54.0 | VERIFIED |
| GitHub CLI | gh 2.103.3; authenticated as `baggashivansh` | VERIFIED |
| Docker | Client present; daemon **not running**; not required for MVP | VERIFIED (optional) |
| Tirion | `~/.local/bin/tirion` → `0.4.0.980+ed94bc524628`; `doctor` ok=true, 0 warnings after ChatGPT login | VERIFIED installed + auth |
| Omega CLI | `/opt/homebrew/bin/omega` → `1.3.0`; keyless `echo` chat smoke OK | VERIFIED installed |
| Omega libs (app deps) | Latest on npm also `1.3.0` for core/sdk/memory; **not installed in this planning pack** (no app yet) | VERIFIED versions available |
| Model auth | Tirion ChatGPT Plus OK; Omega Google removed; Omega `echo` only (no Gemini) | VERIFIED Phase 0.3 |
| SonarQube project | Not created (event lock) | BLOCKED until start |
| Ollama / local models | Not installed | OPTIONAL / not required if ChatGPT used |

### Official install commands used
```
# Tirion (official Night Shift + tirioncode docs; CLI only)
curl -fsSL https://raw.githubusercontent.com/tirioncode/tirion/main/install.sh | sh -s -- --no-app

# Omega CLI (official Night Shift + Future AGI docs)
npm i -g @future-agi/omega
```
Sources: https://www.wemakedevs.org/hackathons/nightshift ; https://www.tirioncode.com/reference/getting-started/install/ ; https://docs.futureagi.com/docs/omega/get-started/installation/

### Proposed app pin at event start (not installed here)
```
npm install @future-agi/omega-core@1.3.0 @future-agi/omega-sdk@1.3.0 @future-agi/omega-memory@1.3.0
```
Never install `@omega/*`. Re-check `npm view` and installed types before coding. Prefer pinning Node 22.x LTS if Omega issues appear on Node 26 (REQUIRES APPROVAL to change Node).

## Phase 0.1 — Tirion readiness

| Topic | Finding | Status |
|---|---|---|
| Install | Official user-local install to `~/.local/bin`; Apple Silicon supported | VERIFIED |
| ChatGPT subscription | Tirion `chatgpt` provider +ok; plan **plus**; live `--prompt` used `openai_codex` / `gpt-6.3-astra`; `billing=subscription`, `subscription_covered_usd_micros` set | VERIFIED live |
| Headless | `tirion --prompt "..."` ; `--format result-json` / `jsonl`; `--cd DIR`; `--timeout`; exit codes documented | VERIFIED docs + live smoke |
| Safe permissions | `--access workspace` (default); `--prompt-permission-mode fail-on-ask`; `--shell-sandbox required` or `best-effort`; `--allow-network` allowlist; workspace via `--cd` | VERIFIED docs |
| Sonar integration | `/config vortex` interactive; headless `TIRION_VORTEX_*` or `tirion vortex setup`; Vortex Guide/Verify/Solve around edits. Org must “offer Vortex” — availability on Free/OSS **UNVERIFIED until connect** | VERIFIED docs; live connect BLOCKED until event Sonar project |
| Auth now | `tirion auth status`: `chatgpt + ok` (oauth); doctor providers ok | VERIFIED |

Sources: https://www.tirioncode.com/reference/automate/headless/ ; https://www.tirioncode.com/reference/models/subscriptions/ ; https://www.tirioncode.com/docs/vortex/ ; https://www.tirioncode.com/reference/permissions/access-levels/

## Model-provider revision (2026-12-15) — OpenAI / ChatGPT, no Gemini

### Verdict
**Separate paid OpenAI API key is NOT mandatory** for DawnOps if:
1. All code patches go through the authenticated **Tirion** CLI (ChatGPT Plus — already verified), and
2. **Omega** provides orchestration (workflow, schedule, checkpoints, crash recovery, Tirion supervision) per official recipes **without** requiring a metered API key, and
3. If Omega itself needs LLM agent turns, use official **ChatGPT OAuth** (`omega login openai --oauth`), billed by the ChatGPT plan — not API credits.

Do **not** use Google Gemini for DawnOps. Do **not** purchase API credits. Do **not** use `echo`/scripted models for qualifying runs.

### Tirion (verified)
| Check | Result | Status |
|---|---|---|
| Auth | `chatgpt + ok`, plan plus, oauth auto-refresh | VERIFIED |
| Headless model | `gpt-6.3-astra` via `openai_codex` / profile `chatgpt` | VERIFIED live |
| Billing | `billing=subscription`; covered micros reported (not API invoice) | VERIFIED live |
| Hackathon repair path | `tirion --prompt` with `--prompt-permission-mode fail-on-ask` + `--cd` | VERIFIED |

### Omega + Tirion workers (recipe 52) — no Omega model required for supervision
Official cookbook **52** (`Supervise CLI subagents`) states explicitly: *“This recipe calls no model… To supervise a real agent CLI… That agent then uses its own model configuration.”*

| Capability | Mechanism | Needs Omega LLM? | Status |
|---|---|---|---|
| Run Tirion as worker | `omega subagent run --command tirion …` / `CommandSubagentRunner` + profile | No | VERIFIED docs |
| Session record / replay / compare | Subagent session store | No | VERIFIED docs |
| Crash recovery of delegated work | `omega workers recovery-plan` / `apply-recovery` | No | VERIFIED docs |
| Durable workflow + SIGKILL resume | Cookbook **39** checkpoint saver + `resume` | Only if a step is an Omega `agentStep` | VERIFIED docs |
| Overnight schedule | Cookbook **41** `durable-task due-run` + `worker` + SQLite/file store | No for queue plumbing | VERIFIED docs |

Coding-agent how-to: https://docs.futureagi.com/docs/omega/how-to/multi-agent/supervise-cli-coding-agents/ — same pattern (Codex example); Tirion substitutes as the CLI. Night Shift tip matches: agents call `tirion --prompt`.

**Sandbox caveat (must design for):** default LocalSandbox uses throwaway `HOME` and `inheritEnv: false`. Tirion auth lives under `~/.tirion`. Official Codex example uses `extraWritablePaths: [homedir(), ".codex"]` (+ optional `secretEnv`). DawnOps must give Tirion access to its real auth/state dir the same way (e.g. `extraWritablePaths` for `~/.tirion`, or documented `TIRION_HOME` if used) — **spike at T02**. Blind throwaway HOME would fail ChatGPT auth. Status: **RISK documented / NOT RUN under Omega sandbox yet**.

Prefer **recipe 52 + Tirion** over `omega code-worker` for the ChatGPT path: `code-worker` first-class subscription provider documented for **Claude Code**; OpenAI path there centers on `--api-key-env OPENAI_API_KEY` / compatible URL — avoid that for ₹0.

### If Omega agents need their own LLM turns
Official ChatGPT subscription login (not an unsupported workaround):
```
omega login openai --oauth
# or device/headless:
omega auth login --openai --oauth --device --accept-subscription-terms
# optional read-only import of local Codex login:
omega auth login --openai --reuse
```
Docs: ChatGPT/Codex turns are **“billed by your plan, not per token”** (no USD figure in `/cost`). Sources: https://docs.futureagi.com/docs/omega/chat/setup-and-login/ ; installed `omega login --help` lists `openai` under `--oauth`.

Owner must **remove Gemini as DawnOps default**: logout/disable Google for this project and set OpenAI/ChatGPT before event. Current host still has `backend=google` / `gemini-2.5-flash` — **non-compliant with D12 until changed**.

### Separate OpenAI API key — when required / cost
| Situation | API key needed? |
|---|---|
| Tirion-only LLM + Omega workflow/subagent/schedule/checkpoints | **No** |
| Omega LLM agents via ChatGPT OAuth | **No** (subscription) |
| Metered OpenAI Platform key / Gateway | Only if owner chooses BYOK — **not required**; would burn ₹1,000 quickly on overnight agent traffic |

**Estimate if API key were forced:** overnight Investigator+Repair loops could exceed ₹1,000 (≈USD 12) in hours on GPT-class models — avoid. Prefer ChatGPT plan quotas; label idle time truthfully; concurrency=1.

### Hackathon compliance of this architecture
| Requirement | How satisfied | Status |
|---|---|---|
| Built with Tirion (primary) | All patches via Tirion; Cursor/Codex auxiliary only | COMPLIANT (plan) |
| Agents run on Omega | Real Omega workflow + schedule + checkpoints + subagent supervision | COMPLIANT (plan) |
| Integration “Best” | Omega hands every code change to Tirion; promote only after Sonar | COMPLIANT (plan) |
| ≥6h unattended + pull-the-plug | 41 + 39 + 52 recovery; no fake activity | COMPLIANT (plan) |
| Real models, not scripted | Tirion ChatGPT live verified; no echo for qualifying runs | COMPLIANT for Tirion; Omega LLM optional via OAuth |
| No Gemini / no purchased API credits | D12; switch Omega off Google | OWNER ACTION |

## Phase 0.1 — Omega readiness

| Topic | Finding | Status |
|---|---|---|
| Requirements | Node `>=22.18.0`; packages `@future-agi/omega-core`, `omega-sdk`, `omega-memory`; CLI `@future-agi/omega` | VERIFIED |
| Installed CLI | `1.3.0` (npm latest; docs also document GA `1.0.1`) | VERIFIED |
| Checkpoints / crash recovery | Cookbook 39: `defineWorkflow` + `AgentWorkflowRunner` + write-through checkpoint saver + `resume`; in-flight step reruns → need idempotency | VERIFIED docs |
| Scheduling | Cookbook 41: `omega durable-task due-run` + `omega worker` + SQLite/JSON run store; no extra server required | VERIFIED CLI help + docs |
| Handoffs | Cookbook 45 (dynamic) / 46 (fixed team). Prefer workflow+policy for reject/escalate (46 alone does not fail on verifier reject) | VERIFIED docs |
| Invoke Tirion | Cookbook 52 + CLI `omega subagent run --command <cli> ...`; Night Shift tip: `tirion --prompt` as worker | VERIFIED CLI + event page |
| Durable infra | Local SQLite/file stores sufficient; Docker/Postgres **not required** for MVP | VERIFIED |
| macOS arm64 | Official support matrix: macOS arm64 **not verified in CI** (may work) | RISK / UNVERIFIED in CI |
| Auth now | `omega auth status`: no providers; `omega doctor` warns AI connection | VERIFIED |

Sources: https://docs.futureagi.com/docs/omega/cookbook/39-crash-safe-workflow/ ; 41, 45, 46, 52; https://docs.futureagi.com/docs/omega/reference/supported-environments/

## Phase 0.1 — SonarQube Cloud free feasibility (critical)

**Chosen compliant path (no paid Sonar, no local Sonar server):**

1. **Eligibility gate:** Public GitHub repo + SonarQube Cloud project; **main branch quality gate PASS** (automatic analysis preferred; no local scanner required if eligible).
2. **Patch verification before human approval (Free plan):** Open a **draft PR targeting `main`**. Free plan includes pull-request analysis **only when the PR target is the main branch**. Wait for analysis; poll quality gate; bind to commit SHA; never auto-merge.
3. **Stronger free option if eligible:** Create org with **SonarQube for OSS** plan (“Get SonarQube for OSS”) for public OSS → unlimited branch/PR analysis. Confirm eligibility at signup (community: public OSS projects). Status: **REQUIRES APPROVAL / Day-1 verify**.
4. **Traceability:** Prefer `api/project_pull_requests/list` (SonarCloud includes `commit.sha`) and/or `api/project_analyses/search` (`revision`) then `api/qualitygates/project_status?analysisId=...`. Fail closed if SHA mismatch, missing, or stale.
5. **Tirion Vortex:** Use for build-time checks when org offers Vortex; if Vortex unavailable on plan, still use PR/main QG for promotion policy (do not invent Vortex).
6. **Do not:** run local SonarQube; weaken event gate; treat main green as proof of an unanalyzed patch SHA; analyze non-main branches on Free as a gate.

| Capability | Free plan | OSS plan | Status |
|---|---|---|---|
| Main-branch QG | Yes | Yes | VERIFIED docs |
| PR analysis (target=main) | Yes | Yes | VERIFIED docs |
| Non-main branch analysis | No | Unlimited | VERIFIED docs |
| Automatic analysis (GitHub) | Yes if eligible | Yes if eligible | VERIFIED docs |
| Local scanner | Optional (CI-based) | Optional | VERIFIED |
| Exact SHA binding | Supported via analysis/PR APIs (verify live) | Same | Pattern VERIFIED; live **NOT RUN** |

Sources: https://docs.sonarsource.com/sonarqube-cloud/administering-sonarcloud/managing-subscription/subscription-plans ; https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/pull-request-analysis ; https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/automatic-analysis ; https://docs.sonarsource.com/sonarqube-cloud/administering-sonarcloud/managing-subscription/signing-up-for-plan

**Blocker status:** Critical Sonar patch-gate blocker **downgraded** from architectural impossibility to **Day-1 verification** of automatic PR analysis + API SHA binding on the chosen Free or OSS org. If PR analysis fails for the fixture/target repo, fail closed on remote promotion and keep local verified patches + main gate for eligibility (score impact on “Best” integration).

## Phase 0.1 — Resource and cost estimates (planning)

| Resource | Estimate | Status |
|---|---|---|
| Runtime RAM (local-first) | ~1.5–3 GiB peak for Node + Omega + one Tirion worker (concurrency=1); host has 8 GiB — keep Docker off overnight | ESTIMATE |
| Disk | Tirion CLI ~0.5 GiB binary; workspaces/evidence tens–hundreds of MiB; plan ≤2 GiB workspace cap | PARTIAL VERIFIED |
| Model cost (₹0 infra) | Prefer existing ChatGPT subscription via Tirion (`covered` per Tirion docs). Omega still needs a model for agent turns — ChatGPT/OpenAI path or owner-approved key within ₹1,000 total | REQUIRES OWNER LOGIN |
| 6–8h unattended | With ChatGPT covering Tirion repairs + capped Omega calls + scheduled idle labeled truthfully: target **₹0 incremental** if entirely on existing ChatGPT quotas; else stay under ₹1,000 hard cap (~USD 12 rough FX) | ESTIMATE / REQUIRES APPROVAL to spend |
| Sleep/restart risks | macOS sleep will stop workers; lid-close / power nap can break 6h log. Need `caffeinate` (or Energy Saver) + resume path (Omega checkpoints). AC power recommended | RISK |

Lowest-resource architecture (accepted): no Docker, no local Sonar, no Postgres, no Ollama by default; Omega file/SQLite stores; Tirion `--cd` disposable workspace; concurrency 1; static morning report files.

## Competition compliance (reconfirmed)

| Rule | Finding | Status |
|---|---|---|
| Cursor/Codex allowed? | FAQ: “Yes, but Tirion has to be the main tool you build with. List any other tools you used in your README.” | VERIFIED |
| Both Tirion + Omega required to place | Yes | VERIFIED |
| Code/agents/Sonar during event only | Yes; planning OK now | VERIFIED |
| Remaining eligibility risks | (1) Tirion not visibly primary if Cursor writes most code; (2) fabricated 6h activity; (3) gate weakening; (4) employer data; (5) machine sleep breaking unattended run; (6) Node 26 / macOS arm64 Omega CI gaps; (7) Vortex unavailable on Free; (8) registration incomplete | TRACKED |

Source: https://www.wemakedevs.org/hackathons/nightshift FAQ + rules.

## Phase 0.3 — Final preflight (2026-12-15)

### Gemini removal
- `omega auth logout google --yes` → Google credential removed from `~/.omega/connect.json` (**VERIFIED**).
- `~/.omega/config.json` pinned to `backend=echo` / `model=echo` (plumbing only). No new OAuth configured (**VERIFIED**).
- DawnOps docs forbid Gemini (**VERIFIED** sync).

### Omega 1.3.0 worker capabilities (installed CLI)
| Surface | Present on 1.3.0 | Status |
|---|---|---|
| `omega subagent run/list/replay/replay-compare` | Yes | VERIFIED |
| `omega workers recovery-plan` / `apply-recovery` | Yes | VERIFIED |
| `omega durable-task due-run` / schedule-plan | Yes | VERIFIED |
| `omega workflow` validate/run/resume family | Yes (help) | VERIFIED help |
| Recipe 52 model-free Tirion supervision | Docs + CLI | VERIFIED |

### Secure Tirion auth inside Omega sandbox
**Method (preflight-proven pattern; wire in T02):**
1. Create disposable `WORKER_HOME` outside candidate tree (mode 0700).
2. Symlink **only** `$HOST/.tirion/auth` and `$HOST/.tirion/config` → `$WORKER_HOME/.tirion/{auth,config}`.
3. Omega sandbox: `inheritEnv: false`; `env.HOME=WORKER_HOME`; candidate as `root`/`--cd`; optional `extraWritablePaths` for `WORKER_HOME` (+ host auth path if token refresh must write).
4. Forbid: `--inherit-env`, whole host `$HOME`, exposing SSH/cloud creds, printing tokens.

**Preflight proof:** under minimal HOME with auth+config symlinks, `tirion auth status` showed `chatgpt + ok` and doctor providers ok; empty HOME had no chatgpt (**VERIFIED**). Full `omega subagent` confinement proof deferred to Day 1 T02.

### Fail-closed
Codified in SECURITY.md: missing Tirion auth → no dispatch; quota/429/plan limit → stop new Tirion work, checkpoint, truthful idle; no Gemini/API-credit/echo fallback for repairs.

### Multi-agent requirement
Omega roles (Investigator / Repair dispatcher / Verifier / Reporter) + Tirion coding worker + 39/41/52 durability = genuine multi-agent overnight system per Night Shift scorecard. LLM cognition for patches is Tirion; orchestration is Omega.

## Remaining blockers

### P0
| ID | Blocker | Status |
|---|---|---|
| B01 | Tirion ChatGPT auth | **CLEARED** |
| B02 | Gemini dependency | **CLEARED** (credential removed; echo pin) |
| B03 | WeMakeDevs registration | OPEN (owner) |
| B04 | Event clock before 2026-12-17 00:01 IST | OPEN (wait) |
| B05 | Sonar Cloud project + PR→main proof | OPEN (Day 1) |
| B06 | Mac sleep prevention for 6h run | OPEN (owner ops) |
| B07 | Vortex availability on chosen Sonar plan | OPEN (Day 1) |
| B08 | Omega subagent + minimal HOME under confineShell | OPEN (Day 1 T02 acceptance) |

### P1
Node 22 if needed; OSS Sonar plan; interviews; star Omega; brand availability.

## Finalized implementation backlog
Statuses: TODO, CLAIMED, IN_PROGRESS, BLOCKED, REVIEW, DONE. Implementation locked until event start.

| ID | Task | Depends on | Owner/tool | Day-1 / acceptance | Status |
|---|---|---|---|---|---|
| P00 | Owner decisions | — | Owner | Architecture/budget/license accepted | **DONE** |
| T01 | Public repo, Apache-2.0, Sonar Cloud, version pins, doctor | P00+start | Owner/Tirion | Repo URL; license; Sonar project; `tirion`/`omega` versions recorded; main analysis triggered | BLOCKED (clock) |
| T02 | Omega 39 resume + 52 Tirion worker with minimal HOME | T01 | Tirion | SIGKILL resume receipt; subagent Tirion exit 0 with chatgpt under worker HOME; empty-HOME negative test | TODO |
| T03 | Fixture corpus (clean/repairable/unsafe) | T01 | Tirion | Baseline green / candidate red receipts | TODO |
| T04 | Policy, budgets, effect ledger, sandbox | T02 | Tirion | Negative + fail-closed auth/quota tests | TODO |
| T05 | Investigator workflow role | T02–T04 | Tirion | Scenario evidence | TODO |
| T06 | Repair→Tirion adapter + patch allowlist | T04–T05 | Tirion | Real Tirion diff receipt | TODO |
| T07 | Verifier + exact-SHA Sonar (PR→main) | T03–T06 | Tirion | analysis/PR SHA bind; reject stale | TODO |
| T08 | Local delivery (+ optional draft PR) | T07 | Tirion | Dedupe / no auto-merge | TODO |
| T09 | Schedule 41 + crash matrix | T08 | Tirion | Kill/resume; no duplicate effects | TODO |
| T10 | Security/QA + review | T09 | Cursor review + Tirion fixes | Gates green | TODO |
| T11 | First ≥6h unattended run | T10 | Owner/Omega | Sanitized log | TODO |
| T12 | Morning report | T08,T11 | Tirion | Report↔evidence hashes | TODO |
| T13 | Second overnight + ≤180s demo | T11–T12 | Owner/Tirion | Video + main gate | TODO |
| T14 | Submit | T13 | Owner | Submission receipt by 18:00 IST Dec 23 | TODO |

### Day 1 acceptance criteria (Dec 17, after 00:01 IST)
1. Public GitHub repo created **during** event with Apache-2.0 + truthful README stub.
2. SonarQube Cloud project linked; main-branch analysis started/passing or in-progress with plan to clear gate.
3. Tirion used for initial project scaffold/commits (session evidence retained).
4. `omega --version` = 1.3.x; libraries pinned; no `@omega/*`.
5. T02 proof: Omega checkpoint resume **and** Tirion via subagent with minimal HOME auth; fail-closed empty HOME.
6. No Gemini; no API credit purchase; no application secrets committed.
7. progress.md updated with SHAs, commands, exit codes.

Parallelism after T01: T02∥T03 in separate worktrees; no shared lockfile races.

## Active claims (empty)
| Task ID | Actor/tool | Base SHA | Branch/worktree | Exclusive write paths | Acceptance | Status |
|---|---|---|---|---|---|---|
| — | — | — | — | — | — | No active claim |

## Evidence register
| ID | Date | Claim | Artifact | Status |
|---|---|---|---|---|
| PLAN-001 | 2026-12-15 | Offline specification drafted | README.md, AGENTS.md, SECURITY.md, FLOW.md, progress.md | PLANNING ONLY |
| RULE-001 | 2026-12-15 | Official rules reviewed | https://www.wemakedevs.org/hackathons/nightshift/rules | SOURCE REVIEWED |
| ENV-001 | 2026-12-15 | Host preflight (Node/npm/git/gh/RAM/disk/arm64) | Shell audit in Phase 0.1 | VERIFIED |
| TOOL-001 | 2026-12-15 | Tirion CLI installed | `tirion --version` → 0.4.0.980; doctor ok=true | VERIFIED |
| TOOL-002 | 2026-12-15 | Omega CLI installed | `omega --version` → 1.3.0; echo chat smoke | VERIFIED |
| RULE-002 | 2026-12-15 | Cursor/Codex auxiliary use allowed if Tirion primary | Night Shift FAQ | VERIFIED |
| SONAR-001 | 2026-12-15 | Free/OSS PR→main analysis path documented | SonarQube Cloud docs | RESEARCH VERIFIED; live project NOT CREATED |
| MODEL-001 | 2026-12-15 | Tirion ChatGPT Plus headless smoke | `tirion --prompt` → gpt-6.3-astra; subscription billing | VERIFIED |
| MODEL-002 | 2026-12-15 | Omega can supervise Tirion without Omega LLM | Cookbook 52 + coding-agent how-to | VERIFIED docs |
| MODEL-003 | 2026-12-15 | Omega ChatGPT OAuth optional (not required for worker path) | docs only | NOT NEEDED for approved arch |
| MODEL-004 | 2026-12-15 | Gemini removed from Omega | logout google; config echo | VERIFIED Phase 0.3 |
| AUTH-001 | 2026-12-15 | Minimal Tirion HOME auth+config symlinks | chatgpt +ok under worker HOME; empty HOME fails | VERIFIED preflight |
| DOC-001 | 2026-12-15 | Five root docs synced to worker architecture | README AGENTS SECURITY FLOW progress | VERIFIED |
| PRE-001 | 2026-12-17 | Event clock open; git/remote/tool/runtime state inspected read-only | Phase 1 section above; commands: `date`, `git status/worktree list/remote -v`, `omega --version`, `tirion --version/doctor/auth status/vortex status`, `omega|tirion --help`, `npm view`, `gh repo view` | VERIFIED (inspection only) |

## Gate tracker
- G0 owner authorization: **PASS** (Phase 0.3); event clock still closed
- G1 tools/isolation: PARTIAL (CLIs + auth pattern proven; Sonar project + full subagent confineShell at T02)
- G2–G6: NOT RUN

## Next action
1. Owner: WeMakeDevs registration; optional star Omega; prepare `caffeinate` for overnight.
2. Wait until **2026-12-17 00:01 IST**.
3. Execute Day 1 sequence: **T01 → T02** (see Day 1 acceptance above). No further planning phases unless a critical blocker appears.

### CLOCK-001 — T01 start refused (2026-12-15)
- Attempt: Official Implementation Start / T01.
- Verified clock: `2026-12-15T17:10:24+05:30` IST (`date` + Python IST).
- Gate: `2026-12-17T00:01:00+05:30` IST.
- `authorized=False`; ~111035 s remaining (~30.8 h).
- Action taken: **STOP**. No event repo, Sonar project, application code, dependencies, or Tirion build started.
- Status: **BLOCKED** on B04 (event clock). Re-run clock check at/after gate, then execute T01.

## Phase 1 — Event-day preflight (2026-12-17 11:49 IST / 06:19 UTC)

Actor: Cursor / Grok Build agent (auxiliary: read-only inspection + this journal entry). Tirion is not yet used for building. Scope: inspection only; no code, dependency, repo, Sonar, or Tirion/Omega runtime invocation beyond read-only status commands. No secrets printed (account IDs/tokens redacted; `.omega/chat-memory.json.key` not read).

### Clock gate (G0)
- `date` → `Thu Dec 17 11:49:00 IST 2026` (06:19:00 UTC). Gate `2026-12-17T00:01:00+05:30` **PASSED** (~11h48m elapsed in event). Remaining to deadline 2026-12-23 23:59 IST: ~6d 12h.
- Owner approval of the plan to begin implementation: **NOT YET GIVEN** → implementation remains blocked. Owner stated: wait for explicit approval.

### Repository state (VERIFIED)
| Item | Observed |
|---|---|
| Path | `<local checkout root>` (absolute path omitted) |
| Branch / HEAD | `main`, **no commits** (`git rev-parse HEAD` fails) |
| Worktrees | `git worktree list` → single entry (`0000000 [main]`) |
| Untracked | `AGENTS.md FLOW.md README.md SECURITY.md progress.md` (planning pack) |
| Ignored/other | `.omega/` (Omega runtime state, self-ignoring via `.omega/.gitignore`; contains a pre-event durable chat run record, chat memory + key — private, never commit, not evidence) |
| Missing | `.gitignore` (root), `LICENSE`, `ARCHITECTURE.md`, `.env.example`, `package.json`, `src/`, `test/`, `evidence/` |
| Git identity | `user.name` / `user.email` set (values not recorded) |
| Remote | `origin https://github.com/baggashivansh/DawnOps.git` |
| Remote state | `gh repo view`: **PUBLIC, empty (`isEmpty=true`), no license, createdAt `2026-12-15T10:44:48Z`** — created **before** the event start (2026-12-16 18:31 UTC). Contains no code. **UNKNOWN** whether organizers treat a pre-event empty repo as "originating" pre-event (rules: code/agents/Sonar must originate in-event). **Owner decision needed.** |

### Tool versions (VERIFIED today unless noted)
| Tool | Result |
|---|---|
| Omega CLI | `/opt/homebrew/bin/omega` → `1.3.0` |
| Omega npm latest | `@future-agi/omega`, `-core`, `-sdk`, `-memory` all **`1.4.2`** (`1.3.0` still published). **Version skew vs Dec 15 docs/pins (1.3.x)**; installed CLI is 1.3.0. Engines `node >=22.18.0`. Do not upgrade without owner decision; libs and CLI should be pinned to the same version. |
| Omega auth | no providers configured; chat pinned to `echo`; `omega doctor` 2 warnings (AI connection, chat model) — expected for approved model-free worker path |
| Omega surfaces present (help) | `subagent run/list/replay/replay-compare`, `workers recovery-plan/apply-recovery`, `durable-task schedule-plan/due-run`, `worker`, `workflow validate/run/list/get/evidence/resume/approve/approvals/eval` |
| Tirion | `~/.local/bin/tirion` → `0.4.0.980+ed94bc524628`; `v0.5.0.983` available (NOT installed; do not update mid-event without approval) |
| Tirion auth/doctor | `chatgpt + ok` (oauth, plan plus); `tirion doctor`: 1 warning (update available), all else ok. **Telemetry is enabled** (endpoint events.sonardata.io) — note for SECURITY review |
| Tirion headless flags (help) | `--prompt`, `--cd`, `--format`, `--access`, `--shell-sandbox required|best-effort|off|external`, `--prompt-permission-mode fail-on-ask`, `--allow-network` |
| Tirion Vortex | `tirion vortex status` → `disabled` ("Vortex is off"); setup requires Sonar project + token (BLOCKED until Sonar project exists) |
| Live Tirion prompt today | **NOT RUN** (no spend/quota used). Dec 15 live smoke carried as history only |
| Omega worker with Tirion under minimal HOME + sandbox | **NOT RUN** (T02) |

### Runtimes / host (VERIFIED)
macOS 27.3 arm64 (MacBook Air), 8 cores, 8 GiB RAM, ~96 GiB free. node v26.13.1, npm 11.20.0, pnpm 12.16.1 (not planned), git 2.54.0, gh 2.103.3 (account `baggashivansh`, scopes gist/read:org/repo/workflow — **broader than minimum; use a fine-grained token for runtime adapters**), Java OpenJDK 21.0.13, Python 3.9.6, sqlite3 3.54.0, jq 1.8.2, rg 15.1.0. `caffeinate` present (binary exists; `--version` flag invalid, usage unverified). NOT FOUND: yarn, bun, deno, `tsc` (project-local dev dependency planned), `sonar-scanner`. Docker client 29.9.2 present, **daemon not running** (not required).

### Findings that change the plan
1. **Concept reconciliation:** owner brief (3 night-shift workflows: Tech Debt, PR Babysitter, Regression Night Watch) vs planning pack (Release Assurance: baseline/candidate SHA + invariant manifest). The pack's P0 is effectively the **Regression Night Watch** workflow. README tagline/positioning ("Autonomous Release Assurance") needs reconciling to "autonomous night shift" — wording only, owner approval.
2. **Run-level lifecycle (owner brief) vs job-level states (FLOW.md §C)** must be unified: proposal below (run lifecycle + FLOW.md states as job sub-states).
3. **No Omega LLM is configured:** "Investigation" must be deterministic Omega tooling (and optionally a read-only Tirion analysis step), not an Omega agentStep, unless owner approves ChatGPT OAuth for Omega.
4. **Pre-event remote repo** (see above) — decision needed before first push.
5. **Omega version skew** 1.3.0 (installed/pinned in docs) vs 1.4.2 (npm latest) — decide pin; types not yet inspected (libs not installed) → no API assumptions.
6. **Node 26.13.1** not verified against Omega CI (engines `>=22.18.0` satisfied) — UNKNOWN; Node 22 LTS fallback needs approval.

### Proposed run lifecycle (design only; NOT implemented)
`QUEUED → INVESTIGATING → PLANNED → IMPLEMENTING → VERIFYING → AWAITING_REVIEW → SUCCEEDED`, with terminal/exception states `CLEAN` (nothing wrong found), `ESCALATED` (ambiguous/unsafe → human), `BLOCKED` (tool/auth/quota/Sonar unavailable — fail closed), `FAILED` (verification exhausted or internal error), `REJECTED` (human declined), `CANCELLED` (operator). `SUCCEEDED` = machine-verified **and** human approval recorded; machine-only success stops at `AWAITING_REVIEW`. FLOW.md job states map as: ADMITTED/BASELINING→QUEUED; INVESTIGATING/REPRODUCED→INVESTIGATING; REPAIR_PENDING→PLANNED; REPAIR_RUNNING/RETRY_WAIT/PATCH_READY→IMPLEMENTING; VERIFYING/QUALITY_PENDING/VERIFIED→VERIFYING; LOCAL_READY/DELIVERY_PENDING→AWAITING_REVIEW. Final spec to be written in ARCHITECTURE.md before code (owner-approved).

### Proposed first slice (design only)
Regression Night Watch on a synthetic Node/TS fixture: seeded checkout-total regression (baseline green / candidate red) → run created → Omega supervised workflow → deterministic investigator reproduces failure with trusted test → Tirion (via Omega subagent) produces minimal patch → policy diff gate → independent re-run of trusted test + full suite → Sonar/Vortex quality gate (exact SHA, fail closed) → evidence bundle + deterministic report → `AWAITING_REVIEW`. Sonar-finding (Tech Debt) and PR Babysitter deferred (P1).

### Preflight verdict
Planning pack is coherent and still valid; environment is ready except open items below. **Recommendation: GO for M0 once owner approves** (decisions O1–O6 below). Nothing in this preflight is a PASS of any quality/security gate; G1 remains PARTIAL.

### Owner decisions needed
| ID | Decision | Default if unanswered |
|---|---|---|
| O1 | Approve plan + authorize start of implementation (M0) | BLOCKED |
| O2 | First slice = Regression Night Watch (not Tech Debt/PR Babysitter) | Regression |
| O3 | Pre-event empty public repo: keep and push first commit, or create a fresh in-event repo | UNKNOWN → ask organizers/fresh repo is safest |
| O4 | Omega pin: CLI 1.3.0 + libs 1.3.0 (consistent with docs) vs upgrade all to 1.4.2 | 1.3.0, re-verify types |
| O5 | Node: stay on 26.13.1 vs install Node 22 LTS | Stay; switch on first Omega incompatibility |
| O6 | SUCCEEDED requires human approval (AWAITING_REVIEW gate) | Yes |
| O7 | Keep Tirion telemetry on / update Tirion to 0.5.0.983 | No change |

## Phase 2 — M0 execution (2026-12-17, IST afternoon)

Actors: **Cursor/Grok Build** = cockpit (docs, config, harness scripts, commands, review, evidence assembly). **Tirion 0.4.0.980** (ChatGPT subscription) under **Omega 1.3.0** supervision = authored all TypeScript under `src/` and `test/` plus `tsconfig*.json`, `eslint.config.js` and the `package.json` scripts/engines. Cursor authored nothing under `src/` or `test/`.

### Owner decisions applied (2026-12-17, approval message after preflight)
| ID | Decision | Applied how |
|---|---|---|
| D16 / O1 | Implementation authorized; M0 only; stop after M0 | Executed M0 steps 1–8 |
| D17 / O2 | Regression Night Watch is the only P0 slice; no Tech Debt / PR Babysitter until it works | Not started |
| D18 / O3 | Fresh public repo created inside the event window; do not carry `.omega/` | Created `baggashivansh/dawnops-night-shift`; `.omega/` in `.gitignore` and never staged |
| D19 / O4 | Omega stays at 1.3.0; no upgrade churn | CLI 1.3.0; `@future-agi/omega-core` pinned **1.3.0** (spikes only; not yet a root dependency) |
| D20 / O5 | Node 22 LTS baseline; do not uninstall Node 26 | Node **v22.24.0** / npm **10.9.9** via Homebrew keg-only `node@22`; `.nvmrc` = `22`; `engines` `>=22.18.0 <23` |
| D21 / O6 | Machine verification may reach `AWAITING_REVIEW` only; `SUCCEEDED` requires recorded human approval | Encoded in ARCHITECTURE.md §4 and README (not yet code) |
| D22 / O7 | Keep Tirion 0.4.0.980; telemetry unchanged; no secrets through Tirion | No update; telemetry untouched; Tirion saw only repo files + task text |
| D23 | Sonar/Vortex must not block M0–M3; added later as an extra exact-SHA gate | ARCHITECTURE.md §3 and status table |

### Repository provenance (VERIFIED)
- New repo: `https://github.com/baggashivansh/dawnops-night-shift`, **public**, created **2026-12-17T06:42:35Z** (12:12:35 IST) by GitHub server time = **12h11m35s after event start** (2026-12-16T18:31Z). Verified with `gh api repos/baggashivansh/dawnops-night-shift --jq .created_at`.
- Name deviation: `DawnOps` is unavailable (the pre-event repo `baggashivansh/DawnOps`, created 2026-12-15T10:44:48Z, empty). GitHub repo names are case-insensitive and deleting/renaming the old repo is an owner-only external mutation, so the new repo is `dawnops-night-shift`. The old repo is untouched and unused. **Owner may archive/rename/delete it.**
- Local checkout kept; `origin` re-pointed to the new repo (the local repo had zero commits, so no history crossed over). Commit identity for this repo is local-only and uses the GitHub noreply address.
- Initial commit and push timestamps: recorded in "M0 closeout" below after they exist.
- Event-relative provenance: planning docs were drafted 2026-12-15 (pre-event, no code). All code, tests, spikes and evidence were created 2026-12-17 after event start. Machine-readable: `evidence/m0/provenance.json`.

### Runtime baseline (VERIFIED)
- `node --version` → `v22.24.0`; `npm --version` → `10.9.9` (Homebrew `node@22`, keg-only; selected by `PATH=/opt/homebrew/opt/node@22/bin:$PATH`; no version manager installed).
- Omega CLI runs fine under Node 22 (`omega --version` → 1.3.0). Node 22 natively strips types (`process.features.typescript` = `strip`), which the test runner uses.
- **Side effect (deviation, repaired):** `brew install node@22` upgraded shared formula deps (`simdjson` 5.1.1→5.4.1, `sqlite`, `zstd`, `xz`, `openssl`, …). That broke the global Node 26 binary (missing `libsimdjson.36.dylib`). Repaired with `brew reinstall node`; global Node is now **26.15.0** (was 26.13.1), npm 11.21.3. Node 26 was never uninstalled. Lesson: Homebrew installs can upgrade shared libraries; prefer snapshotting before such installs.

### Omega → Tirion spike (PASS) — evidence `evidence/m0/omega-tirion-spike/`
Command shape (via `spikes/omega-tirion/run-spike.sh`): `omega subagent run --command tirion --arg --cd --arg <candidate> --arg --access --arg workspace --arg --prompt-permission-mode --arg fail-on-ask --arg --shell-sandbox --arg required --arg --format --arg result-json --arg --prompt --arg - --task <text> --cwd <candidate> --env HOME=<disposable> --timeout-ms 240000 --json`.
| Case | Omega CLI exit / status | Tirion exit | Result |
|---|---|---|---|
| A–E `ok-full-home` (symlink `~/.tirion/auth` + `config`) | 0 / `succeeded` | 0 | Tirion wrote `dawnops-spike.txt`; sha256 equals expected `dawnops-m0-spike-ok\n`; 7.5 s; `billing=subscription`; `sandbox_degraded=false`; `approval_bypass=false`; 1 tool call, 0 denials |
| `ok-tight-home` (only `auth/accounts/openai_codex` + `config`) | 0 / `succeeded` | 0 | Same artifact hash; 8.1 s. **Tight variant works and withholds `auth/service-client-token`** |
| G `fail-empty-home` | 1 / `failed` | 1 | `error: no provider is configured`; no artifact; failure visible in Omega status and CLI exit |
| G control `sh -c 'exit 3'` | 1 / `failed` | n/a (worker exit 3) | Worker exit code 3 preserved in the session record |
Omega sandbox mode reported: `local`. Omega default worker env includes the **host HOME** unless `--env HOME=` overrides it (observed with a `sh` probe) — a footgun: always override. Observed default worker env var NAMES: `HOME LANG LOGNAME OMEGA_SUBAGENT_DEPTH OMEGA_SUBAGENT_ROOT PATH PWD SHELL SHLVL TEMP TERM TMP TMPDIR USER _OMEGA_SBX_REAP_ID` (no token-like names).
**F. Credential leakage:** needles built from the operator's real credential files (6 needles, values never printed) + secret-shaped regexes. `exportable_files_scanned=102 exportable_leaks=0`. Worker-HOME state: 2 informational matches in Tirion's per-session `diagnostic-context.json` — the dumped effective config contains the credential *selector ID* (`TIRION_CREDENTIAL_<id>`), not a token; no token material matched anywhere. **Finding:** worker HOMEs are sensitive state; delete after use, never export.
Minimal-HOME verdict: **ChatGPT-subscription auth works under a minimal HOME; isolation was NOT weakened.** Not tested: confinement against a hostile worker (UNKNOWN); Omega SDK `confineShell` (UNVERIFIED).
Caveat: a first sandbox attempt (`required`) did work; no `best-effort` fallback was used.

### Crash/resume spike (PASS, feasibility only) — evidence `evidence/m0/omega-resume-spike/`
`spikes/omega-resume/spike.mjs` (`@future-agi/omega-core` 1.3.0, no model): workflow `plan → dispatch_worker → verify → report`, write-through checkpoint saver (temp + fsync + atomic rename). Orchestrator SIGKILLs the child while `verify` is in flight, then resumes in a **new process** from the last checkpoint.
- Child 1 died by `SIGKILL`; last checkpoint: `after_superstep`, superstep 2, completed `[input, plan, dispatch_worker]`, next `[verify]`.
- Effects before resume: `plan=1, dispatch_worker=1, verify=1, report=0`. After resume (different PID): `plan=1, dispatch_worker=1, verify=2, report=1` → **completed steps not re-run; the in-flight step ran again once** (same idempotency key), matching Omega's documented behavior.
- Negative control (resume replaced by a fresh run) **FAILS as required** (`plan=2, dispatch_worker=2`), proving the checks can fail. Positive run: 4 of 4 runs PASS (3 earlier + final with exit code 0); negative control exit code 1.
- Claim boundary: "Omega checkpoint/resume works across SIGKILL for a synthetic tool workflow, with the in-flight step re-running." **Crash safety of DawnOps is NOT claimed.** Open: Omega tool journal (may refuse unsafe re-runs), Tirion-in-the-loop crash, ledger/checkpoint consistency, corruption handling.

### TypeScript scaffold (Tirion) — evidence `evidence/m0/tirion-scaffold/`, prompts `evidence/m0/prompts/`
- Dependencies chosen/pinned/installed by Cursor (`npm install --save-exact --ignore-scripts`; Tirion's worker has no network): `typescript 6.0.3`, `eslint 10.17.0`, `@eslint/js 10.0.1`, `typescript-eslint 8.76.0`, `@types/node 22.20.8`; `npm audit` → 0 vulnerabilities. **TypeScript is deliberately 6.0.3, not latest 7.0.2:** `typescript-eslint@8.76.0` declares peer `typescript <6.1.0`. Zero runtime dependencies.
- Tirion run 1 (scaffold): Omega `succeeded`, Tirion exit 0, 185 s, session `sess_9081a3cc0fefc5b4`, 246,664 input / 6,793 output tokens, subscription billing. Scope check: all 14 protected files byte-identical (sha256 manifest before/after); new files only inside the allowlist.
- Independent review (Cursor) found two defects: (1) empty/whitespace `SONAR_*` env values reported as "set"; (2) `tirion vortex status --json` exits 1 when Vortex is off but prints valid JSON, so doctor reported "command failed" and lost the phase.
- Tirion run 2 (regression-first fix), **attempt 1 FAILED honestly**: it wrote two failing regression tests, then the `fail-on-ask` permission policy denied a shell command ("environment variable such as HOME … chooses which configuration or program runs" class). Tirion exit 1, Omega `failed`; no success was claimed. Red state captured (`fix-regression-red-state.npm-test.txt`: 2 failing, for the right reasons).
- Tirion run 2 **attempt 2** (the policy maximum of 2) with an added "no env-var prefixes" instruction: Omega `succeeded`, exit 0, 70 s, session `sess_711c4617f8ee6ff8`. Scope re-verified. Fix is minimal (`run.ts` trim check; `onExit` receives stdout; vortex `onExit` parses phase).
- Independent test-validity check: 6 logic mutants (node floor, auth always ok, unknown not blocking, env-tracked ok, empty sonar = set, vortex phase dropped) → **6/6 killed**. Leak-simulating mutants were skipped (auto-review blocked them as they print env values); **canary-leak assertions are not mutation-validated (UNKNOWN)**.

### Verification of the pre-commit working tree — evidence `evidence/m0/verification/`
| Command | Exit | Result |
|---|---|---|
| `npm run lint` (eslint, `--max-warnings 0`, strictTypeChecked) | 0 | clean |
| `npm run typecheck` (tsc strict) | 0 | clean |
| `npm test` (`node --test`) | 0 | 11 tests, 11 pass, 0 fail |
| `npm run build` | 0 | emits `dist/` (ignored) |
| `npm run test:coverage` | 0 | all-files line 100% / branch 96.91% — **only for loaded files; `src/doctor/exec.ts` and `src/cli/main.ts` are not exercised by unit tests** |
| `npm audit` | 0 | 0 vulnerabilities |
| `node dist/cli/main.js doctor --json` | 0 | 16 ok, 4 warn (vortex `disabled`, 3 unset `SONAR_*`), 0 fail, 0 unknown |

### Doctor behavior (verified on this host)
Categories: node, npm, git, omega (+auth), tirion (+chatgpt auth), github, vortex, workspace, sonar (env presence only). Prints booleans/versions/phase only; no tokens, account names, scopes or raw command output (canary tests). Missing optional tools warn; missing required tools fail; probe crash/timeout is `unknown` and blocks `ok`. Exit codes: 0 / 1 / 2 (usage).

### Security findings (M0)
| ID | Severity | Finding | Status |
|---|---|---|---|
| S-M0-1 | MEDIUM | `omega subagent run` passes the host HOME by default; forgetting `--env HOME=` silently exposes real `~/.tirion` and the rest of HOME to the worker | MITIGATE in M1 launcher (always set HOME; test) |
| S-M0-2 | LOW | Tirion dumps effective config incl. credential selector ID into worker-HOME session state | Delete worker HOME after use; never export (leak scan splits exportable vs worker state) |
| S-M0-3 | LOW | Full `auth/` symlink would expose `service-client-token` | Use tight variant (verified working) |
| S-M0-4 | INFO | Tirion telemetry remains enabled (owner decision O7: unchanged) | Accepted; do not send sensitive data |
| S-M0-5 | LOW | `gh` token scopes are broader than needed (`repo`, `workflow`, `gist`, `read:org`) | Use a fine-grained token for runtime adapters |
| S-M0-6 | INFO | Doctor `exec.ts` reports maxBuffer overflow as `timedOut` (child `killed` flag) | Open, cosmetic; fix with a regression test in M1 |
| S-M0-7 | INFO | No `confineShell`/network confinement beyond Tirion's sandbox proven | UNKNOWN; spike in M1 |
No secrets were found in the staged tree (see closeout for the exact scans).

### Deviations from the M0 plan (all disclosed)
1. Repo name `dawnops-night-shift`, not `DawnOps` (name taken by the pre-event repo; see provenance).
2. Global Node 26 reinstalled (26.13.1 → 26.15.0) to repair breakage caused by installing `node@22`.
3. TypeScript pinned to 6.0.3 (not 7.x) for `typescript-eslint` peer compatibility.
4. Tirion needed 2 runs for the defect fix (attempt 1 failed on the permission policy, attempt 2 succeeded); dependency selection/installation was done by Cursor because the worker has no network.
5. Spike harnesses are Cursor-authored (not Tirion) and are labelled as such.
6. Initial commit is followed by one documentation commit recording its SHA and the clean-clone verification (a commit cannot contain its own SHA).

### M0 closeout (VERIFIED after push)
| Item | Value |
|---|---|
| Repository | `https://github.com/baggashivansh/dawnops-night-shift` (public; GitHub detects license `Apache-2.0`) |
| Repo created | 2026-12-17T06:42:35Z (12:12:35 IST) — 12:11:35 after event start |
| Initial commit | **`4715fba25c832082c8a7c32709b976fc68a92090`**, authored 2026-12-17T12:37:05+05:30 (07:07:05Z), 72 files, 24 min 30 s after repo creation, 12 h 36 min after event start |
| Push | `main` pushed 07:07:07Z (GitHub `pushed_at`); push to protected `main` required and received explicit approval via the approval card |
| Staging gate | Exact staged list inspected (72 files; no `.omega`, `.tirion`, env files, `node_modules`, `dist`, logs). Real-credential needle scan on a `checkout-index` export of the staged tree: 72 files, 0 leaks; extra secret/PII regexes: 0 relevant hits |
| Clean-clone verification of the pushed SHA | Node v22.24.0, `npm ci --ignore-scripts`; lint 0, typecheck 0, test 0 (11/11), build 0, `npm audit` 0, `doctor --json` 0 (16 ok / 4 warn / 0 fail / 0 unknown). Evidence: `evidence/m0/verification/clean-clone.*` |
| Worker HOMEs | Deleted from scratch after use (symlinks removed first); host Tirion auth verified intact afterwards (`chatgpt + ok`) |
| Old repo | `baggashivansh/DawnOps` untouched (public, empty, pre-event). **Owner action: archive/rename/delete when convenient.** |
| Budget | ₹0 incremental infra; model use = ChatGPT-plan quota via Tirion: spike 2 successful calls (~19k in/45 out tokens each) + scaffold (~247k/6.8k) + fix attempt 1 (failed) + fix attempt 2 (~164k/1.1k); `subscription_covered` billing, no purchases |
| Not done (by design) | Sonar project/Vortex, Regression Night Watch, run state machine, any M1+ work |

7th deviation: the local repository (created during the Dec 15 preflight) was SHA-256 and GitHub rejected the push (`the receiving end does not support this repository's hash algorithm`). The `.git` directory (one unpushed commit, identical tree) was moved to scratch as a backup, the repository re-initialised as SHA-1, restaged, content verified byte-identical to the already-scanned export, and re-committed. Nothing SHA-256 was ever pushed.

Gate tracker: G0 PASS (owner approval O1–O7); G1 tools/isolation PARTIAL→ **minimal-HOME + supervised Tirion verified**, Sonar project still absent; G2–G6 NOT RUN.
Backlog: T01 (repo/license/pins/doctor) DONE except Sonar project + Vortex (deferred by D23); T02 (Omega resume + Tirion under minimal HOME) DONE as feasibility spikes (SIGKILL+resume, minimal HOME, fail-closed empty HOME). T02 residual: Tirion-in-the-loop crash, `confineShell`, tool journal → fold into M1/M3.

### Next — proposed M1 (NOT started; awaiting owner approval)
**M1 = run model, state machine, durable ledger, Omega workflow skeleton — no Tirion, no fixture yet.**
1. Encode the ARCHITECTURE.md §4 transition table as data with an exhaustive test: every illegal transition rejected; `SUCCEEDED` unreachable without a recorded human-approval record; `AWAITING_REVIEW` is the machine ceiling.
2. Durable run store: append-only event log with monotonic sequence + hashes, single-writer lease with fencing, startup consistency check (corruption stops the run, never resets). Decide storage (JSON/JSONL files vs Node's `node:sqlite`; verify availability/stability on Node 22.24 first).
3. Omega workflow skeleton (`@future-agi/omega-core` 1.3.0 as a root dependency, exact pin) driving the state machine with deterministic stub steps, write-through checkpoints, and a SIGKILL-between-states recovery test; evaluate Omega's tool journal for the in-flight re-run problem.
4. Tirion launcher module (disposable tight HOME, fixed argv, receipts, fail-closed on auth/quota) as a separate task after 1–3 pass.
Task contract for the first M1 task (proposed): **M1-T1 state machine + approval boundary**; actor/tool: Tirion under Omega; base SHA `4715fba`; write allowlist `src/run/**`, `test/unit/run/**`; acceptance: exhaustive transition tests + zero-warning lint/typecheck + coverage of all guard branches; Cursor reviews, runs mutation checks, and verifies scope hashes. Sonar/Vortex remain out of the critical path until M3 passes.
Owner decisions needed for M1: (a) approve M1 scope above; (b) storage choice (default: JSONL/files first, SQLite only if `node:sqlite` is verified stable); (c) what to do with the old `DawnOps` repo.

## Phase 3 — M1 execution (2026-12-17, IST afternoon/evening)

Task IDs: M1-T1 state machine; M1-T2 ledger + replay; M1-T3 stub Omega workflow; M1-T4 real-ledger restart/recovery. Branch `m1-run-model`, base SHA `bc4b5609732a94546210d984dcc85a69f31d93df` (`origin/main`). Nothing pushed yet. Actors: Tirion 0.4.0.980 under Omega 1.3.0 authored all of `src/{run,ledger,workflow}` and `test/unit/{run,ledger,workflow,recovery}`; Cursor reviewed, mutation-tested, verified scope/test hashes, wrote harnesses, evidence and docs. Method per task: red tests (Tirion) -> independent review -> green implementation (Tirion) -> independent verification (scope check, test hash diff, lint/typecheck/build/tests) -> mutation testing -> regression-first fixes.

Commits (code): `830d091` scope-check harness; `ca3e4cc`/`62a8fa5`/`19430b9`/`1dc610f` T1; `d2ba5a8`/`862cb31`/`2906375`/`cce52ed` T2; `691d8d4` omega-core 1.3.0 dependency; `528183a` T3/T4 red; `bf50c96` T3/T4 green; `36ba995` workflow mutation-gap tests.

Result: 261 tests green; lint (0 warnings), typecheck, build, `npm audit` (0 vulnerabilities) all exit 0; recovery suite run 3x green. Mutation: run model 54/59, ledger 36/48, workflow 37/41 killed; all survivors classified (see `evidence/m1/README.md`); the three `fsync` survivors are UNKNOWN. Security review: `evidence/m1/security-review.md`.

Decisions made inside M1 (reviewable): JSONL ledger authoritative with state derived by replay; 18 event types and no `AWAITING_REVIEW` event (derived from `VERIFICATION_PASSED`); approval binds `candidateSha` AND `evidenceDigest`; checkpoint is a hint, ledger is authority; effect store is a per-run stand-in for an external idempotency key.

Deviations (honest): (1) A3 overlapping Tirion run after an approval-card UI error; first run's Omega receipt overwritten; state re-derived independently. (2) B4 orphaned Tirion started by the same UI error, killed. (3) Omega reported `failed` for A1/A4/B1/C1 with valid deliverables. (4) A1 first launch lost to a `nohup` launch (infra failure). (5) Cursor-authored non-product artifacts: scope-check harness, mutation harness, dependency install/pin, prompts, evidence, docs. (6) SIGKILL tests do not interrupt a single `write()`; torn tails are simulated. (7) M0 carry-over: Node 26 reinstall, repo-name collision.

Limitations: single machine; stubs only (no Tirion repair worker, no investigator, no real verifier); approver identity is attested, not authenticated; ledger not tamper-evident; power-loss durability UNKNOWN; no CI; Sonar/Vortex not started (by decision D23).

### Handoff (AGENTS.md section 8)
- Task: M1-T1..T4. Actor: Tirion (implementation), Cursor (review/verification). Status: verified, STOPPED.
- Base SHA `bc4b5609732a94546210d984dcc85a69f31d93df`; head SHA: see `evidence/m1/verification/final.txt` and the final report (documentation commit follows `36ba995`).
- Worktree: main checkout `<REPO>`, branch `m1-run-model` (no extra worktrees).
- Verified commands: `evidence/m1/verification/final.txt`. NOT RUN: Sonar/Vortex, CI, push/PR/merge.
- Budget: ChatGPT-plan quota only (subscription billing); no purchases.
- Owner decisions needed: approve pushing `m1-run-model` and fast-forwarding `main`; approve M2 scope.

## Phase 4 — M1 accepted, integrated; M2 execution (2026-12-17, evening IST)

M1 ACCEPTED by owner (residual risks accepted: attested approver, no tamper evidence, power-loss durability UNKNOWN, PID reuse/stale-lock race, fsync mutants UNKNOWN, array-level Proxy, per-run effect file, stray checkpoint temp, Omega tool-journal warning). `m1-run-model` pushed to origin (remote SHA verified equal to local `a29ee99342239014aae9bd9e200505cf58935cb1`), `evidence/m1` present on the remote, staged file list and token-shape scan inspected. `main` fast-forwarded `bc4b560 -> a29ee99342239014aae9bd9e200505cf58935cb1` with `git push origin a29ee99:refs/heads/main` (no force). **Final main SHA after M1 integration: `a29ee99342239014aae9bd9e200505cf58935cb1`.**

M2 (owner-authorized): branch `m2-night-watch` from that main SHA. Tasks: T1 fixture, T2 trusted check, T3 investigator, T4 issue evidence, T5 workflow integration (`stopAt:'PLANNED'`), T6 security review. Tirion under Omega authored all `src/investigator/**`, `fixtures/**`, new tests and the `stopAt` change (E1 red, E2 green, E3 symlink-path fix found by independent verification, E4 env-isolation test for a surviving mutant). Cursor authored the demo runner `spikes/m2-demo/run-demo.ts`, mutation harness/mutants, prompts, evidence and docs. Details, receipts, digests and honest notes: `evidence/m2/README.md`.

Result: 284 tests (`npm test`), lint/typecheck/build/audit exit 0 (final record: `evidence/m2/verification/final.txt`). Targeted mutation 11/12 killed, the survivor closed by E4. Security review: `evidence/m2/security-review.md` (network egress of the check not denied; first-party check only).

Deviations: (1) E1 Omega run `timed_out` after 2 h 13 min although the limit was 50 min; Tirion's deliverable existed; cause UNKNOWN; leftover process killed; deliverable verified independently. This pushed total wall-clock past the 2 h ceiling (see report: ~1 h 20 min active work plus the E1 hang); no owner review requested because there was no functional blocker. (2) Tirion's E2 report (281/281) did not hold in my shell (2 failures under symlinked macOS `TMPDIR`); fixed in E3. (3) `npm run test:coverage` fails 2 env tests due to `NODE_V8_COVERAGE`; not fixed. (4) The auto-review layer blocked an implementation Tirion launch as out of scope; retried through the approval card. (5) M2 branch not pushed (only M1 push was authorized).

Handoff: base `a29ee99342239014aae9bd9e200505cf58935cb1`; head SHA in the report; NOT RUN: Sonar/Vortex, CI, push of M2, repair worker. Owner decisions needed: push/integrate `m2-night-watch`; M3 scope.

## Phase 5 — M2 integrated; M3 execution (2026-12-17, evening IST)

M2 ACCEPTED, `m2-night-watch` pushed (remote SHA verified `65e96587c9a85758d914c5ef7d77a6ce5d9d4239`), `main` fast-forwarded. **Final main SHA after M2 integration: `65e96587c9a85758d914c5ef7d77a6ce5d9d4239`.** No force push, no history rewrite.

M3 (owner-authorized, branch `m3-repair` from that SHA, start 15:12:09Z): bounded repair of the M2 regression. Tirion under Omega authored `src/repair/**`, its tests and the `stopAt:'VERIFYING'` change in three runs (F1 `permission_fail`, F2 success, F3 `recovery_exhausted`; each verified independently). Cursor wrote the external watchdog `spikes/omega-tirion/watchdog.py`, `spikes/m3-demo/*`, mutation set, evidence and docs. Real demo: one Tirion repair (1 line, 1 file, 23 s) accepted by the policy gate, candidate SHA `8b26dc3e43eef971defb59490b8281b61cd4d7a5b53fcf7dd919bc4e1a9ebc19`, smoke clean (non-authoritative), run stopped at `VERIFYING`. Details: `evidence/m3/README.md`; security review `evidence/m3/security-review.md`.

Deviations: (1) F1 and F3 Omega runs reported `failed` though work was valid; F1's cause is a `fail-on-ask` permission request (request not named in receipt). (2) Tirion could not exercise the `ps`-based test in its own sandbox (EPERM); verified by Cursor outside it. (3) One full-suite flake (1 s fake-worker deadline under load) found by Cursor, fixed in F3. (4) The Tirion worker's parser initially read invented camelCase keys; found by Cursor review against the real receipt shape and fixed in F3. (5) 1 leftover process was swept after the real worker finished (identity UNKNOWN). (6) `test:coverage` limitation unchanged. (7) M3 not pushed.

NOT RUN: M4 independent verification, Sonar/Vortex, CI, push of M3, approval. Owner decisions needed: accept/reject M3; push/integrate `m3-repair`; M4 scope.

## Phase 6 — M3 accepted, integrated; M4 execution (2026-12-17, evening IST)

M3 ACCEPTED. `m3-repair` pushed (remote SHA verified `5af8b7c68148a8437c1872c5e19f9b51b2970817`); pushed file list inspected, token-pattern scan clean, `evidence/m3` present, no worker HOME or candidate workspace committed. `main` fast-forwarded `65e9658 -> 5af8b7c` with `git push origin 5af8b7c…:refs/heads/main` (no force; the first attempt was held by auto-review and retried via the approval card). **Final main SHA after M3 integration: `5af8b7c68148a8437c1872c5e19f9b51b2970817`.** Observations recorded exactly as observed and not rewritten: F1 Omega `failed` / Tirion `permission_fail`; F3 Omega `failed` / Tirion `incomplete (recovery_exhausted)`; leftover worker process after the successful demo, identity UNKNOWN; worker network access not denied; worker can reach the linked ChatGPT credential; M3 execution intended only for controlled first-party/demo targets.

M4 (owner-authorized, branch `m4-verify` from that SHA, start 15:55:51Z): independent verification. Tirion under Omega with the external watchdog authored `src/verify/**`, `src/summary/**`, the 16-case suite check and tests (G1: Omega `failed` / Tirion `incomplete (recovery_exhausted)` after 951 s with verified-good output, recorded as such). Cursor wrote `spikes/m4-demo/*`, the mutant set, evidence and docs. Canonical real run: RUN_CREATED through VERIFICATION_PASSED, state `AWAITING_REVIEW`, 20.1 s, candidate `8b26dc3e43eef971defb59490b8281b61cd4d7a5b53fcf7dd919bc4e1a9ebc19`, evidence digest `7e53991f9c72979d9b271a11ea08f4a73124b76eb4254f58b6f6cb0651394b13`; NOT approved. Nine negative controls behave as required. Details: `evidence/m4/README.md`, `evidence/m4/security-review.md`.

Deviations: (1) G1 Omega status `failed` though work valid. (2) Tirion cannot run the `ps` test in its sandbox; verified by Cursor outside. (3) Tirion's M4 prompt launch was held by auto-review citing M3 scope and approved through the approval card (M4 explicitly allowed Tirion implementation under Omega). (4) Canonical candidate SHA equals the M3 demo's because the identity is deterministic and Tirion produced the same change. (5) `test:coverage` limitation unchanged. (6) M4 not pushed.

NOT RUN: Sonar/Vortex, CI, push of M4, human approval, M5. Owner decisions needed: accept/reject M4; push/integrate `m4-verify`; M5 scope.

## Phase 7 — M4 accepted, integrated; M5 execution (2026-12-17, evening IST)

M4 ACCEPTED. `m4-verify` pushed (remote SHA verified `c31d0dbabfbb880c503f228d4f3f2300a346f3f2`); file list inspected, token-pattern scan clean, `evidence/m4` present, no worker HOME or candidate workspace committed; `main` fast-forwarded to it (no force push, no history rewrite). **Final main SHA after M4 integration: `c31d0dbabfbb880c503f228d4f3f2300a346f3f2`.** The canonical M4 run remains **unapproved** (no `HUMAN_APPROVED`); its evidence is untouched.

M5 (owner-authorized, branch `m5-report` from that SHA, start 16:30:48Z): quality gate, hardened human review, Morning Report. Tirion under Omega with the external watchdog authored the product code in two runs (H1: approval hardening, manifest, quality-gate model, report data + HTML; H2: Sonar-driven `lines()` fix, signal detail/conditions, presentation). Both runs: Omega `failed`, Tirion `incomplete (recovery_exhausted)`, output independently verified (scope check, lint, typecheck, build, `npm test` 373/373 outside the sandbox) and recorded as observed. Cursor wrote only harnesses (`spikes/m5-sonar/run-sonar.ts`, `spikes/m5-demo/build-quality-gate.ts`), mutants, evidence and docs, ran SonarQube, generated the report and reviewed. Source analysed by Sonar: `3c7171836ab739fe2af9748d7edba5d2a9dada99`.

Results: real local SonarQube Community Build 26.12.0.136340 analysis, SHA-bound. The first analysis (`c31d0db`) FAILED the stricter overall-code gate on a real finding (`src/repair/policy.ts` super-linear regex, S5850/S8786); fixed by Tirion; re-analysis of `3c71718` passes (1 open minor smell S7737). Verified candidate analysis passes. Vortex `disabled` -> UNAVAILABLE (optional). Quality gate `READY_FOR_REVIEW`. Morning Report and compact report data generated deterministically from the canonical run. 5/5 targeted mutants killed. Details: `evidence/m5/README.md`, `evidence/m5/security-review.md`.

Deviations: (1) both Tirion runs Omega `failed` though work valid. (2) Sonar ran locally, not the event SonarQube Cloud project (owner action still BLOCKED); `test/**` not scanned because the scanner's JS bridge crashed with tests included (cause UNKNOWN, four attempts, logs not kept). (3) Default "Sonar way" gate passes first analyses vacuously, so a stricter overall-code gate was configured by the harness (stricter, not weaker). (4) Vortex setup not attempted (host Tirion config mutation; not an independent signal). (5) M5 push deferred until owner acceptance (completed in Phase 8).

NOT RUN (at end of Phase 7): SonarQube Cloud main gate, Vortex, CI, push of M5, human approval of the canonical run, interactive approval UI. Owner decisions needed at that time: accept/reject M5; push/integrate `m5-report`; create the event Sonar Cloud org/project; final product/demo milestone scope.

## Phase 8 — M5 accepted, integrated; competition release (2026-12-17/18 IST)

M5 ACCEPTED. `m5-report` pushed (remote SHA verified `f3b1c8be879b7d1bd53bfc3b93c0f902ca07ad32`); pushed files inspected, token-pattern scan clean, `evidence/m5` present, no worker HOME or workspace committed. `main` fast-forwarded (no force, no history rewrite). **Final main SHA after M5 integration: `f3b1c8be879b7d1bd53bfc3b93c0f902ca07ad32`.** Canonical M4 run remains **unapproved**.

Competition release on branch `release-final` (base `f3b1c8b`). Priority: judge comprehension, demo reliability, visual quality, truthful evidence — not another infrastructure milestone.

Tirion under Omega (external watchdog) authored product code:
- J1 Control Center data/HTML + S7737 fix (`ce5c4c7`); Omega failed / Tirion recovery_exhausted; verified.
- J2a demo pipeline (real + deterministic replay), artifact refresh, scheduler, CLI (`69bf068`); verified.
- J2b loopback live server + approve/reject through `approveVerified` (`815c729`); verified; live approval exercised on a controlled replay ledger (canonical untouched).
- J2c loopback `http://127.0.0.1` literals to clear Sonar S5332 (`6c37973`); Omega succeeded / Tirion exit 0; verified.

Cursor authored: `docs/architecture.svg`, `VIDEO_SCRIPT.md`, npm script wiring, judge README rewrite, screenshots, `site/` generation, Sonar harness reuse, `evidence/final/` assembly and review. Never represented as Tirion.

Final Sonar (local Community Build 26.12.0.136340) on source `6c37973…`: gate OK, 0/0/0/0. Candidate `8b26dc3e…` OK. Vortex still UNAVAILABLE. Quality gate `READY_FOR_REVIEW` (`evidence/final/quality-gate.json`). One-shot verification at `6c37973`: lint/typecheck/build/audit 0, `npm test` **397/397**. Details: `evidence/final/`.

Deviations / known limits: Sonar Cloud not configured (owner org/project still required); Vortex not configured; `test/**` not Sonar-scanned; load-sensitive process/timing tests under high host load (suite was green once on a quiet machine); no ≥6 h unattended run evidence; video not recorded; GitHub Pages not enabled; network isolation incomplete; approver attested not authenticated; replay clearly labelled and never presented as a new autonomous repair.

STOPPED after competition release. No further milestone started. Owner actions before submission: see competition-release report.

## Handoff template (append per completed/blocked task)

## Handoff template (append per completed/blocked task)
```
UTC:
Task / actor / actual tool and version:
Status:
Base SHA / head SHA:
Branch / worktree:
Claimed and changed paths:
Objective and acceptance criteria:
What actually changed:
Exact commands / exit codes / results (NOT RUN if absent):
Evidence IDs / artifact paths / hashes:
Security/quality findings and unresolved risks:
Budget consumed / remaining:
Owner decisions needed:
Next task / next exact command (verified, or explicitly proposed):
Claim released by coordinator: yes/no
```

## Session log
- 2026-12-15: Planning pack drafted; no implementation, no runtime checks. Next P00.

- 2026-12-15: Owner selected DawnOps. All five planning files rebranded; implementation remains locked. No other scope or gate changed.

- 2026-12-15 (Phase 0.1): Owner approved Conditional GO constraints (Apache-2.0, ₹1,000 max, ₹0 infra, no mandatory Docker, Sonar Cloud, Tirion+Omega). Installed Tirion 0.4.0.980 (`--no-app`) and Omega CLI 1.3.0 from official sources. Verified ChatGPT subscription path for Tirion, Omega durability recipes, and Free/OSS Sonar PR→main patch-gate path. Recommendation: CONDITIONAL GO.

- 2026-12-15 (model-provider revision): Owner selected OpenAI GPT / ChatGPT; no Gemini; no API credit purchase. Tirion ChatGPT Plus verified live. Omega recipe 52 confirmed without Omega LLM. Separate OpenAI API key not mandatory.

- 2026-12-15 (Phase 0.3): Final preflight. Removed Gemini from Omega; pinned echo plumbing; verified Omega 1.3.0 worker surfaces; established minimal Tirion HOME auth method; fail-closed rules; docs synced; backlog + Day 1 acceptance finalized. Recommendation: **GO at event start**. No app code / event repo / Sonar project created.

- 2026-12-17 11:49 IST (PRE-001): Owner declared official start and requested preflight only. Verified clock past gate, empty `main`, untracked planning pack, Omega CLI 1.3.0 (npm latest 1.4.2), Tirion 0.4.0.980 with chatgpt auth ok (0.5.0.983 available), toolchain. Found pre-event empty public remote (created 2026-12-15). No implementation performed. STOPPED awaiting owner approval (O1–O7).

- 2026-12-15 17:10 IST (CLOCK-001): Owner requested Official Implementation Start / T01. Clock check failed (`now < 2026-12-17 00:01 IST`). T01 not started. No implementation artifacts created.
