## J2b — Implemented

Added the loopback-only live Control Center, serialized human decisions through `approveVerified` and `rejectVerified`, artifact refresh, and CLI integration. No direct ledger append, merge, or deployment.

**Base:** `release-final` at `7cbc82413f6f6dac8c5520aae6cabc111faa4683`. No Git mutations.

### Files changed

- Created `src/control/server.ts`
- Created `src/cli/serve.ts`
- Modified `src/cli/cli.ts`
- Created `test/unit/control/server.test.ts`
- Created `test/unit/cli/serve-cli.test.ts`

An unrelated `README.md` modification appeared during execution; I left it untouched.

### Verification

| Check | Exit | Result |
|---|---:|---|
| `npm test` — red | 1 | 388 passed, 9 failed |
| `npm run lint` — final | 0 | Zero warnings |
| `npm run typecheck` — final | 0 | Passed |
| Requested targeted `node --test` | 0 | 26/26 passed |
| `npm test` — final run 1 | 1 | 396/397 passed |
| `npm test` — final run 2 | 1 | 396/397 passed |

**Red failures:** CLI argument validation, live approval, candidate/evidence mismatch and mutation, terminal rejection, blocked gate, CSRF/malformed requests, loopback/routes/symlinks, missing marker, and the existing orphan-sweep test.

Both final full-suite runs failed only `garbage exit and detached orphan sweep` (`sweptProcesses >= 1`), consistent with the documented sandbox limitation. All new tests passed.

### Route table

| Method | Path |
|---|---|
| GET | `/` |
| GET | `/morning-report.html` |
| GET | `/report-data.json` |
| GET | `/control-data.json` |
| POST | `/approve` |
| POST | `/reject` |

Unknown routes return 404; incorrect methods return 405 with `Allow`.

**Notice codes:** `APPROVED`, `REJECTED`, `NOT_AWAITING_REVIEW`, `CANDIDATE_MISMATCH`, `EVIDENCE_MISMATCH`, `CANDIDATE_CHANGED`, `QUALITY_GATE_NOT_READY`, `BAD_REQUEST`.

### Decisions and remaining limits

- Preserved the immutable J2a bare-`serve` diagnostic alongside the new usage message.
- Used the requested CSP header including `frame-ancestors 'none'`; the immutable renderer’s meta omits that directive.
- CSRF and Host/Origin checks mitigate browser forgery and DNS rebinding, not malicious local processes capable of retrieving the token. Actor identity is attested, not authenticated.
- Serialization is process-local. Artifact refresh failure after a durable decision cannot roll back that decision.
- Weak or untested: CLI signal shutdown, exhaustive header/notice validation, refresh-failure recovery, and cross-process concurrency.
- **Not run:** build, real-worker operation, external scans, or browser-level testing.

No dependencies added or paid services used.

J2b is implemented. All 26 targeted tests pass, including the new server and CLI tests. Lint and typecheck pass.

Both final `npm test` runs produced **396 passed, 1 failed**. The sole failure is the existing `garbage exit and detached orphan sweep` test, which also failed at the red checkpoint. Its process-sweep assertion is consistent with the documented sandbox limitation.

No failures caused by this task’s changes remain. I left the unrelated worker code and test untouched. Full-suite green remains unverified outside the sandbox.
