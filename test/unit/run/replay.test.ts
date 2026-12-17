import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyEvent, replay, type RunState } from '../../../src/run/state.ts';
import { event, history, paths, payloads, rejects } from './helpers.ts';

await test('new run begins in QUEUED', () => {
  const state = replay(history(paths.QUEUED));
  assert.deepEqual(state, {
    runId: 'run-0001', status: 'QUEUED', terminal: false, lastSequence: 1, eventIds: ['id-1'],
    ...payloads.RUN_CREATED, attemptsStarted: 0, inFlight: null, investigationCompleted: false,
    planDigest: null, candidate: null, verified: null, blocked: null, terminalReasonCode: null, decision: null,
  });
});

await test('replay is deterministic and equals incremental application', () => {
  for (const path of Object.values(paths)) {
    const inputs = history(path);
    const copy = structuredClone(inputs);
    const state = replay(inputs);
    assert.deepEqual(state, replay(inputs));
    assert.deepEqual(state, inputs.reduce<RunState | null>(applyEvent, null));
    assert.deepEqual(inputs, copy);
  }
});

await test('snapshots are deeply frozen, independent of input and subsequent events', () => {
  const signal = { ...payloads.RUN_CREATED.signal };
  const initial = applyEvent(null, event('RUN_CREATED', 1, { signal }));
  signal.kind = 'changed';
  assert.deepEqual(initial.signal, payloads.RUN_CREATED.signal);
  const prior = structuredClone(initial);
  applyEvent(initial, event('INVESTIGATION_STARTED', 2));
  assert.deepEqual(initial, prior);
  for (const path of Object.values(paths)) {
    const state = replay(history(path));
    assert.ok(Object.isFrozen(state));
    for (const value of Object.values(state)) assert.ok(Object.isFrozen(value));
  }
});

await test('empty history, wrong first event and repeated creation fail visibly', () => {
  rejects(() => replay([]), 'EMPTY_HISTORY');
  rejects(() => replay([event('INVESTIGATION_STARTED')]), 'ILLEGAL_TRANSITION', 1);
  rejects(() => replay(history(['RUN_CREATED', 'RUN_CREATED'])), 'ILLEGAL_TRANSITION', 2);
});

await test('ordering: start at one, no gap, duplicate sequence, regression or mixed runId', () => {
  rejects(() => replay([event('RUN_CREATED', 2)]), 'SEQUENCE_VIOLATION', 2);
  const prefix = history(paths.INVESTIGATING);
  for (const sequence of [1, 2, 4]) {
    const bad = { ...event('INVESTIGATION_COMPLETED', 3), sequence };
    rejects(() => replay([...prefix, bad]), 'SEQUENCE_VIOLATION', sequence);
    rejects(() => applyEvent(replay(prefix), bad), 'SEQUENCE_VIOLATION', sequence);
  }
  const mixed = { ...event('INVESTIGATION_COMPLETED', 3), runId: 'run-0002' };
  rejects(() => replay([...prefix, mixed]), 'RUN_ID_MISMATCH', 3);
});

await test('duplicate eventId even from a nonadjacent event is not idempotent append', () => {
  const prefix = history(paths.INVESTIGATING);
  const duplicate = { ...event('INVESTIGATION_COMPLETED', 3), eventId: 'id-1' };
  rejects(() => replay([...prefix, duplicate]), 'DUPLICATE_EVENT_ID', 3);
  rejects(() => applyEvent(replay(prefix), duplicate), 'DUPLICATE_EVENT_ID', 3);
});
