# M3 bounded repair

**Controlled first-party/demo targets only. This is not a secure sandbox for arbitrary code.** The worker has network access for its model. Permission flags are guardrails, and the linked host account and config remain sensitive.

`createRepairStages` retains the M2 investigator and stub plan. It validates the issue evidence and facts digest, copies the inspected fixture into a private attempt, and sends only failing observations and rules in `task.md`. Omega supervises Tirion. The external watchdog enforces the clamped 1–1800 second timeout plus a short grace period, then kills the process group. After exit a best-effort process-list sweep kills remaining commands containing the attempt path. It cannot identify descendants that hide that path. The disposable worker HOME is removed without following its links.

| Default gate | Rule |
| --- | --- |
| Scope | Modify existing `src/` `.ts` files only. Deny hidden control paths, credentials, package metadata, tests, checks, dependencies, fixtures, hooks and evidence. |
| Structure | No additions, deletions, links, special files, mode changes, executable files or truncated snapshots. |
| Content | UTF-8 without NUL; at most 32,768 bytes per changed file. |
| Budget | At most 2 files and 12 added + removed lines total. Trim the common line prefix and suffix per file and count both remaining spans. |
| Protected assets | Recompute pinned fixture and check digests. Reject any missing or changed asset. |

Worker claims and exit codes do not establish correctness. A passing diff gets one **non-authoritative** trusted smoke check. The private `candidate.json` binds the contract digest, policy decision, worker summary and smoke result to the candidate identity. The candidate SHA hashes compact ordered JSON containing schema version, pre/post tree digests, patch digest (sorted change records) and sorted paths. Recheck with `assertCandidateUnchanged` before reuse. Attempts are retained; replay of the same uncommitted attempt replaces its directory.

Use `stopAt: 'VERIFYING'`. Only the candidate SHA enters the implementation receipt. M3 does not prove independent verification, quality-gate success or human acceptance. Its verify stage blocks until replaced by M4.
