# M1-T3 / M1-T4 — deterministic stub workflow

**Stages are deterministic stubs. No Tirion worker, no investigation, no repair, no real verification exists in M1.** Omega runs the graph and checkpoints it; the ledger determines which work remains.

## What is a stub

`createStubStages` supplies pure synthetic investigation, planning, implementation and verification. No repository, model, credentials or network. The signal is labelled `stub`; `evidenceDigest` is a stub digest, **not verification evidence**. Hash a step-labelled stub string including runId and attempt with SHA-256 (lowercase hex); use the first 40 hex digits of SHA-256(`stub-candidate:<runId>:<attempt>`) for the candidate. The run schema has no extra evidence label field; never add one to a v1 event. `blockCycles` counts prior RUN_BLOCKED events, not calls.

| Stub scenario | Expected outcome |
| --- | --- |
| happy | Issue, first attempt passes, AWAITING_REVIEW |
| verify-fails-once | TESTS_FAILED, then a new candidate passes attempt 2 |
| attempts-exhausted | Every verification fails; FAILED / ATTEMPTS_EXHAUSTED |
| blocked-then-ok | Implement returns TOOL_UNAVAILABLE while blockCycles is zero; human resume allows success |
| escalate | Investigation escalates: RUN_ESCALATED / NEEDS_HUMAN_TRIAGE |
| clean | NO_ISSUE_FOUND ends CLEAN without planning |
| stage-throws | Plain implementation error blocks with STAGE_ERROR |
| invalid-output | Malformed candidate rejected by ledger: FAILED / STAGE_OUTPUT_INVALID |

## Ledger-first idempotent steps

Use Omega 1.3.0 `defineWorkflow`: `inputStep` → `toolStep` nodes create, investigate, plan, execute, finalize → `outputStep`. Register `tool` closures over the dependencies in a fresh `ToolRegistry` per invocation. Give `OmegaRuntime` tools and an empty provider registry (omitting providers would install echo). No agent nodes. `AgentWorkflowRunner.run` takes input `{runId}` only. Signal and maxAttempts come from the start closure or persisted RUN_CREATED on resume. Omega `succeeded` means workflow completion, **not** run SUCCEEDED.

Read the ledger first in each tool. Skip completed phases, terminal states, BLOCKED and AWAITING_REVIEW; report halted at these stops. Check repeated start against the original creation even when halted: identical input changes no bytes, changed signal gives IDEMPOTENCY_CONFLICT. Missing history on resume is LEDGER_NOT_FOUND. Re-enter an in-flight step with its original attempt and started ID; duplicate appends do not advance history.

Prefix machine IDs with `<runId>:`. Suffixes: `created`, `investigate:started|completed|clean`, `plan:created`, `implement:<n>:started|completed|failed`, `verify:<n>:started|passed|failed`, `terminal:<TYPE>` (append `:<ordinal>` for RUN_BLOCKED, one-based). Execute loops over implementation then verification. IMPLEMENTATION_FAILED skips verification; VERIFICATION_FAILED clears the candidate. Retry either with the next attempt only below maxAttempts, else RUN_FAILED / ATTEMPTS_EXHAUSTED. Investigation or planning failure ends RUN_FAILED with the supplied reason. Any blocked outcome writes RUN_BLOCKED; thrown stage errors do likewise with STAGE_ERROR. Map ledger EVENT_REJECTED on stage output to RUN_FAILED / STAGE_OUTPUT_INVALID. Surface conflicts and storage errors; never disguise them as stage results.

Use a separate effect file per run. `perform` keys are `investigate`, `plan`, `implement:<n>`, `verify:<n>`. Return a committed result without producing again. Serialize concurrent same-key calls. Record only successful stub outcome fields, digests and codes; failures and blocks return to the workflow without caching. One JSON `{key,result}` plus LF per append, one write and fsync, mode 0600. Validate JSON-serializability, strict UTF-8/JSON shape and size. A malformed committed line raises EFFECT_STORE_CORRUPT. Ignore an unterminated suffix and discard it before appending; never complete it accidentally. This models an external idempotency key, not exactly-once remote execution.

## Checkpoint is a hint, ledger is authority

Await `onEvent` for `workflow.checkpointed`. Save the checkpoint object by private temporary file, fsync and rename (0600). Validate run IDs with `isRunId` before path use. Cap reads at 1 MiB; missing, malformed, oversized, truncated or wrong-shaped content yields null. Only call `runner.resume(workflow, {input}, {checkpoint})` for a valid hint with matching `checkpoint.state.input.runId`. Earlier same-run checkpoints may replay tools. Otherwise start a fresh graph from ledger truth. Report the actual path via `omega.resumedFromCheckpoint`; remove the hint at output. Neither path may change committed work.

## Fault-injection hooks

Optional and awaited, absent in production. For investigate, plan, implement:n and verify:n: `before-step`, append STARTED and fire `after-step-started` (both omitted for plan), perform effect, `after-effect`, append completion, `after-step-completed`. For create and terminal (including blocking) only the before and completed hooks surround the append. Finalize fires `awaiting-review` once at AWAITING_REVIEW. Recovery fixtures self-SIGKILL at selected boundaries; the parent checks signal exit, starts a fresh process, and compares replay and receipts to uninterrupted stub runs. Negative controls intentionally omit the key guard and optionally discard ledger knowledge.

## Human review path

Only `appendHuman` writes decisions. Approve and reject require explicit actor, candidate SHA and evidence digest from the reviewer; never fill them from current state. The model binds both verified fields and records decision time. Only approval reaches SUCCEEDED. Rejection is final (REJECTED); cancellation is distinct (CANCELLED), each with its own reason. Only human RUN_RESUMED restores blocked context. IDs use `<runId>:human:approved|rejected|cancelled` or `<runId>:human:resumed:<n>` where n counts committed blocks. No machine step may take this path.

## Not implemented

No Tirion dispatch, actual investigation, repair, verification, regression fixture, Sonar/Vortex, GitHub/PR integration, scheduler, dashboard or reporting. No model calls. Actor strings do not authenticate humans.

## Deviations from the contract

- `load` returns `Promise<AgentWorkflowCheckpoint | null>` after validation. Both stores read compact JSON in the format written by the implementation. Effect files are capped at 8 MiB. Callers must supply one private effect path per run and a single process writer; the in-process queue serializes the whole file.

- `Stages.investigate` has no `failed` variant. Keep the specified union; the general failed-investigation rule is not directly expressible through this API. Test explicit failure via plan and implementation instead.
- Tests assume one raw checkpoint file per run in an isolated hint directory, a 1 MiB effect-line ceiling, and one-based block ordinals.
- The plain thrown stub Error has no code; test its exact constructor and assert the durable STAGE_ERROR reason in the workflow. The no-provider check requires an empty registry rather than Omega's default echo. The network spy covers fetch, not OS-level isolation.
