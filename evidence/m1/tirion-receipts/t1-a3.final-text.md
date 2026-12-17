**M1-T1 / A3 — R1 fix verified.** Base: `62a8fa5`.

### Files changed in the existing worktree
- `src/run/events.ts` — detector thresholds and negative lookbehind.
- `src/run/README.md` — exact detection rules.
- `test/unit/run/regressions.test.ts` — 11 acceptance and 13 rejection tests.

All three changes were already present when I started. I preserved them without additional edits.

### Red observation

The initial `npm test` passed 60/60 because the fix was already present.

A separate read-only regression run loading the committed A2 detector in memory reproduced **11 failures, 13 passes, exit 1**.

All acceptance cases failed: the six ordinary identifiers, three below-threshold tokens, and two embedded-prefix cases. All rejection cases passed.

### Final green results

| Command | Exit | Result |
|---|---:|---|
| `npm run lint` | 0 | PASS |
| `npm run typecheck` | 0 | PASS |
| `npm run build` | 0 | PASS |
| `npm test` | 0 | 60/60 |
| `npm test` | 0 | 60/60 |

No skipped or cancelled tests.

**Not verified:** The original regression-first edit chronology and full-suite red run against A2. The observed red result was regression-only against the committed detector. No Git mutations performed.
