# SECURITY.md — DawnOps / security and quality policy

Status: mandatory controls for Phase 0.3 approved architecture; not yet implemented in application code. Fail closed until runtime verifies controls. Scope: single operator, authorized synthetic/public target, local-first execution (Docker not mandatory). Production, employer and customer systems excluded.

## Threat model
Assets: source integrity, credentials, model budget, checkpoints, trusted tests, evidence and GitHub/Sonar state. Adversaries: malicious repository/issue/fixture, prompt injection, hostile build script/dependency, malicious or incorrect generated patch, compromised token, duplicate worker, interrupted process, network failure. Trust boundaries: operator configuration → Omega control plane → isolated Tirion/target execution → independent verifier → external adapters → public report. Treat every model output and target file as untrusted; policy decisions enforced in code, not just system prompts.

## Mandatory controls
| Area | Requirement |
|---|---|
| Authorization | Explicit repo owner allowlist, immutable SHAs, allowed paths and operations; reject unexpected remote, ref or repo identity. Public does not mean authorized to mutate. |
| Credentials | Separate read/write GitHub credentials where possible; fine-grained selected repo, contents read, PR write and contents write only if needed for branch push; no admin/workflow permissions. Sonar token minimum required. ChatGPT used via Tirion OAuth store — never print tokens; never `inheritEnv: true`. Tirion worker sees only disposable HOME with symlinks to host `~/.tirion/auth` and `~/.tirion/config` (minimum). No whole-home mount. No Gemini keys for DawnOps. |
| Isolation | Local-first: Omega `LocalSandbox` + Tirion `--cd` / shell sandbox; Docker optional, not required. No Docker socket, no host SSH/cloud metadata, no privileged capabilities, no production credentials. Bounded writable candidate workspace; trusted verifier outside candidate writes. No host execution of untrusted npm scripts. If Tirion auth invisible under worker HOME or sandbox policy cannot be verified, refuse live run. |
| Network | Deny by default in target and verification sandbox; explicitly allow required package/model endpoints only via trusted controlled setup/proxy. GitHub/Sonar actions in separate trusted adapters. No arbitrary URLs, localhost/metadata/private network egress or redirects to disallowed destinations. |
| Execution | Fixed executable and argv, no shell interpolation, no model-provided command strings, canonical path checks including symlinks, reject traversal, archive bombs, nested mounts and suspicious file types. Kill entire process tree on timeout. |
| Patch policy | Allow only declared source files; reject changes to trusted tests, contracts, CI, security, auth policy, secrets, lockfiles, dependencies, migrations or binaries by default. Reject symlink/submodule changes. Validate diff size and semantic risk; ambiguous changes escalate. |
| Verification | Trusted tests/manifest pinned outside candidate writes; exact candidate/patch SHA; verifier separate from repair agent. Never accept self-reported pass. |
| Remote effects | Draft PR only after checks and explicit configured permission; deterministic branch/effect ID, reconcile remote before retry; no auto-merge, deployment, deletion or destructive rollback. |
| Data | Synthetic data only in demo. Minimize model context; redact secrets, personal data and sensitive paths from prompts/logs/reports. Do not send entire repos if bounded excerpts suffice. |
| Evidence | Structured append-only logical events, monotonic sequence, UTC, run/job/attempt IDs, artifact hashes, redaction, integrity verification. Hashes detect accidental alteration; do not imply tamper-proof without external anchoring. |
| Storage | Private persistent state mode 0700 directory / 0600 files where supported; atomic checkpoint writes or transactions; single writer lease with fencing; backup/restore tested. Runtime files ignored by Git. |
| Reporting | Escape HTML, no raw model HTML/Markdown execution, no inline scripts or external tracking; safe links only allowlisted HTTPS GitHub/Sonar or relative artifacts; redact before public export. |

## Rate limits and budgets (conservative proposed defaults)
All configurable downward; increases require owner approval. Enforce across process restarts using durable ledger and monotonic elapsed timers where possible. Provider limits and actual pricing take precedence. No automatic spending beyond configured hard cap.

| Limit | Default |
|---|---:|
| Maximum simultaneous jobs | 1 |
| Concurrent Tirion workers | 1 |
| Jobs per shift | 12 |
| Shift duration | 8h max; separately target >=6h unattended |
| Model calls | 200 per shift, 20 per job |
| Model tokens | 500k per shift, 50k per job; pre-reserve estimated maximum before call |
| Model spend | Prefer ChatGPT Plus subscription via Tirion (plan-covered). Owner hard cap ₹1,000 INR total event spend; ₹0 infrastructure. No API credit purchase without explicit approval. No unknown pricing in live mode |
| GitHub requests | 30/min, burst 5; max 1000/shift |
| Sonar polling | no faster than 30s, max 20 polls per analysis |
| Tirion invocation | 15 min per attempt, max 2 attempts per job |
| Test command | 5 min per suite, max 3 executions per phase |
| Network request | 30s timeout; max 3 attempts on safe transient errors |
| Backoff | exponential with jitter, obey Retry-After; cap 120s unless provider requires longer (then defer) |
| Workspace | 2 GiB, 2 CPU, 2 GiB RAM per worker (adjust after measured preflight) |
| Patch | max 5 files, 200 changed lines; reject larger by default |
| Logs | max 100 MiB/shift, rotate and retain sanitized summary; fail safely if full |
| Input | manifest <=64 KiB, individual context excerpt <=32 KiB, total prompt input bounded by model cap |

Rate limiter: token bucket per provider plus global concurrency semaphore; persisted usage and outstanding reservations. Reserve before side effect, reconcile actual spend, charge unknown calls conservatively. On 429 respect server advice; on 401/403 stop adapter and escalate; on 5xx bounded retry for reads; on unknown write outcome reconcile first. Circuit breaker opens after 3 consecutive provider failures, cool-down 5 min, one probe then defer. No infinite retry, retry storms or fail-open.

### Fail-closed: Tirion auth and ChatGPT quota
- Before each Tirion dispatch: under the job’s worker HOME, require `chatgpt` authenticated (`tirion auth status` / doctor). Missing, expired, or wrong-profile auth → do not start Tirion; job → `ESCALATED`/`BLOCKED` with receipt; no silent fallback to API keys, Gemini, or `echo`.
- Tirion non-zero exit / provider auth failure mid-job → stop attempts for that job per retry policy; persist; never claim patch success.
- Subscription quota / rate-limit exhaustion (provider 429 or Tirion plan-limit messaging) → stop admitting new Tirion work; finish safe checkpoint/report; label idle/exhausted truthfully. Do **not** purchase credits, switch to Gemini, or fabricate activity to fill the 6h window.
- Budget ledger or ₹1,000 hard cap exhausted → same stop/persist/report behavior.

Budget exhausted => stop new work, persist and report. Never pad runs with fake activity; if workload exhausted report idle truthfully.

## Secrets and supply chain
Use .env.example placeholders; real secrets injected by operator secret store or ignored env file outside workspace. Disable shell tracing and credential dumps; redact values and patterns before persistent logging; test redaction with canary secrets. Scan tracked files, staged diff, history before public push. If leaked, stop, revoke/rotate and notify owner; deleting file alone insufficient. Pin Node and npm, lock dependencies, use npm ci in isolated setup; prefer ignore-scripts unless reviewed necessary scripts explicitly permitted. Review licenses, advisories, dependency changes and integrity hashes; no random install commands from untrusted content. Pin CI third-party actions to reviewed commit SHAs, least permissions, no privileged pull_request_target execution of PR code, no secrets in untrusted PR workflows. Protect main and require review/checks where available.

## QA gates
- Every task: lint, typecheck, build, targeted tests; full tests before integration. Unit tests cover policy, state transitions, parsers, budgets, retries, redaction, report status. Integration tests exercise actual persistence, adapters with deterministic mocks plus separate real provider smoke tests. E2E exercises baseline→red→patch→green and rejection. Coverage target >=85% line / >=80% branch for owned core; critical authorization and recovery branches explicitly tested.
- Scan secrets, dependencies (npm audit or equivalent), static analysis (SonarQube event gate), licenses, container image if used. Record tool versions/results. Block unresolved critical/high security findings and any event gate failure; lower findings documented and owner-reviewed. No gate weakening, exclusion manipulation, fake test output or ignored failure.
- Negative tests: unauthorized repo/SHA/path, traversal/symlink, shell injection, prompt injection, token leak, SSRF/redirect, malicious npm script, forbidden patch, test tampering, fake model success, missing/stale/wrong SHA Sonar analysis, 429/timeouts, budget exhaustion, disk full, corrupted checkpoints, concurrent worker, kill before/after remote write, duplicate replay, HTML XSS.
- Sonar main gate mandatory for submission. Patch gate must be tied to exact analyzed revision and expected project; poll CE task until terminal then resolve quality result for analysis ID; reject stale, missing or ambiguous association. If plan tier lacks patch analysis, use supported verified isolated analysis arrangement or block remote promotion; never substitute unrelated main green. Main passing does not prove patch safety.
- Verifier requires baseline green (or documented unrelated preexisting failure with explicit non-green outcome), reproducible candidate red, same assertion green after repair, full regression pass, diff policy pass and quality pass. No test modifications by repair worker. Unknown => REVIEW_REQUIRED or BLOCK, never ready.

## Incident handling and retention
Stop affected run on credential leak, unauthorized write, sandbox breach, ledger corruption or suspected evidence tampering. Revoke tokens, preserve redacted evidence, quarantine workspace, inform owner, verify recovery before resume. Never publish raw logs. Proposed private raw retention 7 days, sanitized evidence through judging + owner-approved retention; clean temporary workspaces after evidence capture. Security reports via private channel configured by owner before public launch; do not publish exploit details or secrets in issues. No contact address invented.
