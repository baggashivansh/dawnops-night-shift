# Independent candidate verification

`createVerifiedStages` retains M3 investigation and repair, pins both DawnOps checks at startup and replaces only verification. The machine stops at `AWAITING_REVIEW`. It cannot accept the candidate. The ledger binds the human decision to the candidate and the digest of deterministic facts, not the worker exit, smoke result, timings or prose.

Re-inspect the authoritative fixture and the ledger-selected attempt. Normalize baseline modes to M3's private copy modes, evaluate the patch and recompute the M3 identity. A changed tree takes precedence over an added-file policy violation; a sole empty patch is allowed to face the real regression. Check the receipt against that identity. Materialize only snapshot bytes in a fresh private verification directory and compare the copy digest before execution. Each pinned check runs from a rehashed private copy in a new bounded process with empty environment and read permissions for the check and frozen tree. Validate previously failing M2 cases. Recheck the frozen tree and recompute the original identity after execution, even for a failing check.

| Condition | Outcome |
| --- | --- |
| Both checks and prior failures pass, both trees unchanged | pass; publish facts digest |
| Regression still fails | failed `REGRESSION_STILL_FAILING`; no suite |
| Suite fails | failed `SUITE_FAILED` |
| Missing prior case, invalid investigation, changed check, malformed or contradictory result | blocked |
| Missing runtime, signal, timeout, overflow, unexpected exit | blocked |
| Changed identity/tree, invalid receipt, policy violation, unexpected error | blocked |

`verification.json` is atomically replaced with private permissions. Only ordered compact facts are hashed. When freeze cannot establish an identity, blocked records use the ledger SHA and zero digests for unavailable fields. Unsafe destinations or storage failures cannot guarantee a receipt. Use separate trusted roots; do not share a verification directory with a worker. The morning summary checks evidence against replayed events and publishes only selected metadata and relative change names.

Single-machine, first-party synthetic inputs only. Node permissions are guardrails, not a hostile-code sandbox. Network is not denied. A same-user adversary controlling trusted storage, transient changes restored between measurements, changes after verification, ledger tampering and external quality gates are not ruled out. Re-freeze before using a candidate. No Sonar, deployment, automatic approval or human authentication is provided here.
