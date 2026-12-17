J2a is implemented. All nine new tests passed in both final full-suite runs. Lint and typecheck passed.

**Remaining failure:** `npm test` exited 1 twice, with **388/389 passing** each time. The sole failure was the existing `garbage exit and detached orphan sweep` test at `test/unit/repair/worker.test.ts:47`. Its process inspection reported `EPERM`, preventing the required orphan count.

This is the known sandbox limitation, also observed at the red checkpoint. No task-caused failures remain. I left the unrelated worker and immutable test unchanged.

REAL mode remains unexecuted as requested. No additional changes or Git mutations were made.
