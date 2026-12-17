# FileLedger v1 — design contract

`open` requires an absolute root, creates missing directories recursively (0700), and retains the realpath of a directory not writable by group or others. Reject unsafe paths with `UNSAFE_PATH`. Before I/O every run operation checks `isRunId` (`INVALID_RUN_ID`). Require a real directory at `<root>/<runId>` via lstat, never a symlink. `events.jsonl` and `events.lock` must be regular files, opened with O_NOFOLLOW, created 0600; reject symlinks, directories and FIFOs. Report unexpected I/O as `IO_ERROR`; `LedgerError.errno` exposes only the string error code (for example `EACCES`) or `undefined`. The raw `cause` is discarded so diagnostics omit filesystem paths, contents and payloads.

Machine appends exclude `HUMAN_EVENT_TYPES`; human appends require membership (`WRONG_APPEND_PATH`). Before any write, validate RUN_CREATED as a first event against null state. Rejection leaves the root listing unchanged. Under lock parse and replay before deduplication and make the authoritative decision against actual history. Replay errors become `REPLAY_FAILED` with runErrorCode. Missing or empty history permits only RUN_CREATED; otherwise `LEDGER_NOT_FOUND`, including on read. Clean reads return events and replayed state without locking. If a read sees a partial line, it acquires the writer lock and reloads once. It returns the completed history if clean, reports `TORN_TAIL` if still torn, or `LOCKED` if acquisition times out. For a fresh key enforce 1000 events (`LEDGER_FULL`), build v1 with next contiguous sequence from 1 and `now().toISOString()`, then applyEvent before writing. Wrap RunError as `EVENT_REJECTED` with runErrorCode and leave bytes unchanged. Return event, resulting state and duplicate false.

## Durability guarantee (and what is NOT guaranteed)

Write compact JSON in schemaVersion, eventId, runId, sequence, type, timestamp, payload order plus one LF. Use O_APPEND|O_CREAT|O_NOFOLLOW, one write, looping for short writes. Acknowledge only after write and fsync(fd) succeed; also fsync the run directory on file or directory creation and root on run directory creation. Close and release before returning. Acknowledged events survive process crash (SIGKILL). OS crash and power loss depend on filesystem and hardware. macOS fsync does not force the drive's volatile cache to flush; Node exposes no F_FULLFSYNC. Strict parsing and tail detection expose partial writes, not prevent them.

## Idempotency rule

Within a run, check eventId before legality, even after terminal states. Same type and deep-equal payload return the original event (including timestamp), current state and duplicate true, without writing. Ignore clock changes. Different type or payload gives `IDEMPOTENCY_CONFLICT` without writing.

## Single-writer and locking

Append, recover and torn-read retries create events.lock exclusively (O_CREAT|O_EXCL|O_WRONLY|O_NOFOLLOW), storing JSON with numeric pid and random token, and remove their lock in finally. On EEXIST, kill(pid, 0) success or EPERM means live: poll every lockPollMs (10 ms) until lockTimeoutMs (2000 ms), then `LOCKED`. ESRCH means stale. Empty or unparsable locks are stale only when mtime age exceeds unparsableLockStaleMs (5000 ms); otherwise wait as for live owners. Re-read before stale unlink, remove only unchanged content, then retry. Advisory protection against accidental concurrent writers on one machine only: PID reuse and races between simultaneous stale-lock recoverers remain possible. No distributed locking.

## Torn tail and recovery

Only LF commits. Reject over 8 MiB total or over 1000 committed lines. Require nonempty fatal UTF-8 lines ≤8193 bytes including LF, no BOM or NUL, JSON object exactly matching JSON.stringify of its parsed value (no extra whitespace, CRLF or duplicate keys), validateEvent success and expected runId. Use `LEDGER_CORRUPT` with 1-based offending line and underlying runErrorCode when applicable, including unknown types. Ordering belongs to replay, not parsing.

Report committedBytes and the offset and byte count of any nonempty suffix without parsing it, even valid JSON or incomplete UTF-8. Reads and appends refuse `TORN_TAIL`. Under lock recover validates committed lines first; corruption leaves all bytes untouched. Only ftruncate to committedBytes and fsync if a fragment exists. Return truncatedBytes, zero on clean or repeated recovery. Never remove committed lines. Retry unacknowledged work with the same key.

## Trust model

Use a trusted private root. A torn read needs permission to create and remove the lock. `TORN_TAIL` rules out an active cooperating writer only at the locked recheck; it does not reserve the run for recovery. Between lstat and open, another process could swap a parent directory. O_NOFOLLOW protects the final component only; O_NONBLOCK and descriptor checks prevent blocking on FIFOs but do not eliminate path races or defend against hard links.

No authenticity: anyone with file write access can edit history. A forged schema-valid HUMAN_APPROVED bound to the verified candidate and evidence replays as approved. Actor IDs are attested, not authenticated. Separate producer paths guard against workflow mistakes, not hostile callers.

## Deviations from the contract

The run directory is synced after every fresh append, not only on creation. Recovery also replays the committed prefix before truncating; an illegal history fails with `REPLAY_FAILED`. Lock reads use the same 8 MiB bound as ledger reads; oversized locks fail closed with `LEDGER_CORRUPT`. Lock age uses the host clock for comparison with filesystem mtime; only event timestamps use the injected clock. The concurrency test races identical draft sets; the multibyte cut fixture is an uncommitted fragment because valid v1 fields are ASCII.
