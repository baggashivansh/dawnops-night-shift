# M2 Night Watch — deterministic investigator

Night Watch runs the checkout check on a synthetic fixture. `stopAt: 'PLANNED'` pauses before implementation without changing the ledger or persisting the option. Omit it on resume to continue. No external services or models are used.

## Limitations

Node permission flags are a guardrail, not a sandbox. The before/after digest cannot detect transient fixture swaps during the check. The plan is a labelled stub (SHA-256 of UTF-8 `m2-plan-stub:<runId>`). No repair worker exists: implement and verify block with `NOT_IMPLEMENTED_IN_M2`.

## Input and execution

`inspectFixture` accepts 1–3 slash-separated segments matching `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$` under a trusted root. Reject absolute paths, empty/dot/traversal segments, spaces, backslash and NUL. Require containment under real root, no symlinks in the selection or tree, only directories and regular files. Limit depth to 6 below selection, 64 files, 64 KiB each, 512 KiB total. Throw coded FixtureError. Return real dir, supplied name, file count and lowercase SHA-256 over files sorted by relative POSIX path (UTF-8 byte order), each framed as byte length of path, path bytes, byte length of content, content bytes (unsigned big-endian 32-bit lengths). No metadata. Inspect again after execution; compare before accepting results. This detects persistent edits, not transient swaps.

Invoke nodePath (default process.execPath), `--permission`, separate `--allow-fs-read=<path>` for check and real fixture directory, `--no-warnings`, checkPath, real fixture directory. Default check is sibling `checks/checkout-total.ts` relative to import.meta.url, `.js` for compiled module. Use fixture real cwd and empty env. restrictFs defaults true: Node 22.24.0 successfully stripped types and dynamically imported clean under these flags. False omits permission flags for controlled tests. No write, worker or spawn grants. This is a guardrail, not isolation against hostile code: the synthetic fixture shares a JS realm with the check. Stream suppression handles ordinary fixture logging, not direct descriptor writes or runtime tampering.

`runBounded`: spawn shell false, detached true, stdio ignore/pipe/pipe, only explicit env. Timeout defaults 15000 ms clamped to 100–60000 in investigator. Enforce both byte limits while streaming. On timeout or overflow SIGKILL the group via negative pid, wait for exit, release timers/listeners and settle once. Fatal UTF-8 decoding failure on either stream is spawn-failed OUTPUT_NOT_UTF8, never replacement text.

## Protocol and classification

Check compares five safe integer cents fields in each fixed vector, emitting one JSON line or a short stderr code and exit 70 on inability to run. Require <=8192 bytes, compact JSON.stringify round trip with exactly one final LF, exact keys/types per result.ts, schemaVersion 1. Check and unique case IDs match `^[a-z0-9][a-z0-9-]{0,63}$`; 1–32 cases. Boolean pass must equal fieldwise equality. Throw coded CheckOutputError on violation.

| Condition | Result |
|---|---|
| Inspection error / changed tree | FIXTURE_INVALID / FIXTURE_CHANGED |
| Check script cannot be resolved or read, or spawn fails (including ENOENT or EACCES) | RUNTIME_UNAVAILABLE |
| Timeout / either output cap | CHECK_TIMEOUT / CHECK_OUTPUT_TOO_LARGE |
| Signal / exit other than 0 or 1 (including 70) | CHECK_SIGNALED / CHECK_EXIT_UNEXPECTED |
| OUTPUT_NOT_UTF8 or invalid protocol for 0/1 | CHECK_OUTPUT_MALFORMED |
| Exit 0 with failures or 1 without | CHECK_RESULT_MISMATCH |
| Evidence persistence error | EVIDENCE_WRITE_FAILED |
| Durable 0 all passing / 1 with failures | clean / issue |

All errors return only outcome blocked and fixed reasonCode. Success returns only outcome and evidenceDigest. Never put paths, case details or raw streams in ledger inputs.

## Evidence

`buildFacts(output, checkSha256, fixture)` projects schemaVersion 1, kind regression-investigation, checkId, checkSha256 (script bytes), fixture (name, treeSha256), verdict (issue iff failures), cases in supplied order. Use that fixed key order recursively (id, expected, observed, pass; subtotalCents, discountCents, taxCents, shippingCents, totalCents). factsDigest hashes compact UTF-8 JSON without LF, lowercase SHA-256. Validate runId with run/events.ts isRunId before writing `<root>/<runId>/investigation.json` via private 0600 temporary file, fsync and atomic rename. Store facts, factsSha256 and unbound metadata: inspectedAt from now().toISOString(), durationMs, command (runtime node, repo-relative script or checks/checkout-total, argv array). No raw streams. Ledger timestamp attests event time, not measurement duration.
