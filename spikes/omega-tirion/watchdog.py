#!/usr/bin/env python3
"""External wall-clock watchdog for Omega/Tirion harness runs (Cursor-authored, not product code).

Usage: watchdog.py <deadline-seconds> <record.json> -- <command> [args...]

Runs <command> in its own session/process group. If the deadline passes, SIGTERM then SIGKILL the whole
group (Omega, Tirion and anything they spawned), independent of Omega's own --timeout-ms. Writes a JSON
record: startedAt, deadline, command pid, outcome (exited|watchdog-killed), exitCode, endedAt, durationMs.
"""
import json, os, signal, subprocess, sys, time
from datetime import datetime, timezone, timedelta

def iso(t):
    return datetime.fromtimestamp(t, timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.') + f'{int(t * 1000) % 1000:03d}Z'

def main():
    deadline_s = float(sys.argv[1]); record = sys.argv[2]; cmd = sys.argv[sys.argv.index('--') + 1:]
    start = time.time()
    proc = subprocess.Popen(cmd, start_new_session=True)
    rec = {'command': os.path.basename(cmd[0]), 'pid': proc.pid, 'startedAt': iso(start),
           'deadline': iso(start + deadline_s), 'deadlineSeconds': deadline_s}
    killed = False
    while True:
        rc = proc.poll()
        if rc is not None:
            break
        if time.time() - start > deadline_s:
            killed = True
            for sig in (signal.SIGTERM, signal.SIGKILL):
                try:
                    os.killpg(proc.pid, sig)
                except ProcessLookupError:
                    break
                time.sleep(3 if sig == signal.SIGTERM else 0.2)
                if proc.poll() is not None:
                    break
            rc = proc.wait()
            break
        time.sleep(0.5)
    try:  # sweep any leftover member of the group
        os.killpg(proc.pid, signal.SIGKILL)
        rec['leftoverGroupKilled'] = True
    except ProcessLookupError:
        rec['leftoverGroupKilled'] = False
    end = time.time()
    rec.update({'outcome': 'watchdog-killed' if killed else 'exited', 'exitCode': rc,
                'endedAt': iso(end), 'durationMs': int((end - start) * 1000)})
    with open(record, 'w') as f:
        json.dump(rec, f, indent=2); f.write('\n')
    sys.exit(124 if killed else rc)

main()
