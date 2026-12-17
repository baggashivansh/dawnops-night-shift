## M1-T1 / A1 — RED complete

Created nine files, exclusively within the authorized directories:

- `src/run/README.md` — design contract
- `src/run/events.ts` — event types, error class and validation skeleton
- `src/run/state.ts` — state types and reducer skeletons
- `test/unit/run/helpers.ts`
- `test/unit/run/events.test.ts`
- `test/unit/run/transitions.test.ts`
- `test/unit/run/replay.test.ts`
- `test/unit/run/approval.test.ts`
- `test/unit/run/reachability.test.ts`

### Verification

| Command | Result | Exit code |
|---|---|---:|
| `npm run lint` | PASS — zero warnings | 0 |
| `npm run typecheck` | PASS | 0 |
| `npm test` | RED — expected failures | 1 |

**36 tests total: 11 passed, 25 failed, 0 skipped.** All existing doctor tests passed. All new run tests failed against the unimplemented skeletons.

**Contract deviations:** None.

**Repository note:** Actual HEAD was `830d09127e995a5423814f26029c8cf2ffcf646d`, one commit beyond the supplied base, adding only the scope-verifier harness. No Git mutations performed.

**No validation, transition or replay behaviour was implemented in this phase.** The skeleton functions throw `new Error('not implemented')` as requested.

The authorized RED phase is complete. The 25 failures are intentional: the task explicitly requires failing tests against unimplemented skeletons.

- Lint: **PASS**, zero warnings.
- Typecheck: **PASS**.
- Tests: **11 passed, 25 failed**, as required.

No further changes were made. Making the new tests pass requires authorization for the GREEN implementation phase.
