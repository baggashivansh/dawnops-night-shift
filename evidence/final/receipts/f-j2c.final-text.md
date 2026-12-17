Changed only `src/control/server.ts` to use explicit loopback URL templates and enforce matching Host–Origin pairs. Routes, responses, and missing-Origin behavior are unchanged. No suppressions added.

| Verification | Exit | Result |
|---|---:|---|
| `npm run lint` | 0 | 0 errors, 0 warnings |
| `npm run typecheck` | 0 | Passed |
| Control and CLI tests | 0 | 18 passed, 0 failed, 0 skipped |

The tests ran once and emitted an Omega journal warning.

**Not verified:** SonarQube finding clearance. No SonarQube scan, build, or full suite was run.
