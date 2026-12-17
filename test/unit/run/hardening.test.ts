import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RunError, validateEvent } from '../../../src/run/events.ts';
import { applyEvent, replay } from '../../../src/run/state.ts';
import { event, history, paths, rejects } from './helpers.ts';

const exits = [['RUN_FAILED', 'FAILED'], ['RUN_ESCALATED', 'ESCALATED'],
  ['RUN_CANCELLED', 'CANCELLED']] as const;
for (const [from, step] of [['INVESTIGATING', 'investigation'], ['IMPLEMENTING', 'implementation'],
  ['VERIFYING', 'verification']] as const) {
  await test(`${from}: blocking preserves the in-flight ${step}`, () => {
    const before = replay(history(paths[from]));
    assert.equal(before.inFlight?.step, step);
    const blocked = applyEvent(before, event('RUN_BLOCKED', before.lastSequence + 1));
    assert.equal(blocked.status, 'BLOCKED');
    assert.equal(blocked.terminal, false);
    assert.deepEqual(blocked.inFlight, before.inFlight);
  });
  for (const [type, status] of exits) {
    await test(`${from}: ${type} clears the in-flight ${step}`, () => {
      const before = replay(history(paths[from]));
      assert.equal(before.inFlight?.step, step);
      const input = event(type, before.lastSequence + 1, { reasonCode: 'STEP_INTERRUPTED' });
      const after = applyEvent(before, input);
      assert.equal(after.status, status);
      assert.equal(after.terminal, true);
      assert.equal(after.inFlight, null);
      assert.equal(after.terminalReasonCode, 'STEP_INTERRUPTED');
    });
  }
}

for (const [from, type, status, reason] of [
  ['BLOCKED', 'RUN_CANCELLED', 'CANCELLED', 'STOP_BLOCKED'],
  ['AWAITING_REVIEW', 'RUN_CANCELLED', 'CANCELLED', 'STOP_REVIEW'],
  ['INVESTIGATING', 'NO_ISSUE_FOUND', 'CLEAN', null],
  ['AWAITING_REVIEW', 'HUMAN_APPROVED', 'SUCCEEDED', null],
  ['AWAITING_REVIEW', 'HUMAN_REJECTED', 'REJECTED', 'REVIEW_DECLINED'],
] as const) {
  await test(`${from}: ${type} leaves nothing in flight`, () => {
    const before = replay(history(paths[from]));
    assert.equal(before.status, from);
    if (from === 'BLOCKED') assert.deepEqual(before.inFlight, { step: 'verification', attempt: 1 });
    const input = event(type, before.lastSequence + 1, reason ? { reasonCode: reason } : {});
    const after = applyEvent(before, input);
    assert.equal(after.status, status);
    assert.equal(after.terminal, true);
    assert.equal(after.inFlight, null);
    assert.equal(after.terminalReasonCode, reason);
  });
}

const created = event('RUN_CREATED');
const readers = {
  validateEvent, replay: (x: unknown) => replay([x]), applyEvent: (x: unknown) => applyEvent(null, x),
};
function malformed(input: unknown) {
  for (const read of Object.values(readers)) rejects(() => read(input), 'MALFORMED_EVENT');
}
function trap(): never { throw new Error('unexpected property access'); }

await test('reject cycles, deep payloads and oversized strings', () => {
  const payload: Record<string, unknown> = { ...created.payload };
  payload.self = payload;
  malformed({ ...created, payload });
  const cycle: Record<string, unknown> = { ...created };
  cycle.payload = cycle;
  malformed(cycle);
  let deep: object = {};
  for (let i = 0; i < 5000; i++) deep = { x: deep };
  malformed({ ...created, payload: deep });
  malformed({ ...created, eventId: 'x'.repeat(100000) });
});

await test('required fields cannot be getters', () => {
  for (const get of [() => created.runId, trap]) {
    malformed(Object.defineProperty({ ...created }, 'runId', { enumerable: true, get }));
  }
});

for (const key of ['ownKeys', 'getOwnPropertyDescriptor', 'get'] as const) {
  for (const [name, read] of Object.entries(readers)) {
    await test(`${name} rejects a throwing ${key} proxy`, () => {
      const proxy = new Proxy(event('RUN_CREATED'), { [key]: trap });
      rejects(() => read(proxy), 'MALFORMED_EVENT');
    });
  }
}

await test('reject non-data values, hidden keys and serialization hooks', () => {
  for (const maxAttempts of [1n, Symbol('n'), () => 2, undefined, NaN, Infinity, new Date(0), new Map()]) {
    malformed(event('RUN_CREATED', 1, { maxAttempts }));
  }
  malformed({ ...created, sequence: -0 });
  malformed({ ...created, [Symbol('extra')]: 1 });
  malformed(Object.defineProperty({ ...created }, 'hidden', { value: 1 }));
  malformed({ ...created, toJSON: () => created });
});

await test('reject inherited fields and prototype-related own keys', () => {
  malformed(Object.create(created));
  const inherited: unknown = Object.create(created.payload);
  malformed({ ...created, payload: inherited });
  const payload: unknown = JSON.parse('{"__proto__":{"x":1}}');
  malformed({ ...created, payload });
  for (const key of ['__proto__', 'constructor', 'prototype']) malformed({ ...created, [key]: {} });
});

await test('reject primitives and arrays in place of records', () => {
  for (const input of [null, undefined, 1, 'event', true, false, [], [created]]) malformed(input);
  malformed({ ...created, payload: [] });
  malformed(event('RUN_CREATED', 1, { signal: [] }));
  malformed({ ...event('INVESTIGATION_STARTED'), payload: [] });
});

await test('replay requires a dense array of data elements', () => {
  for (const input of [{ length: 1, 0: created }, 'events', null] as unknown[]) {
    rejects(() => replay(input as readonly unknown[]), 'MALFORMED_EVENT');
  }
  const sparse = new Array<unknown>(3);
  sparse[0] = created;
  sparse[2] = event('INVESTIGATION_COMPLETED', 3);
  rejects(() => replay(sparse), 'MALFORMED_EVENT');
  const accessor = Object.defineProperty([created], 0, { get: () => created });
  rejects(() => replay(accessor), 'MALFORMED_EVENT');
});

function creation() {
  return { ...created, payload: { maxAttempts: 2, signal: { kind: 'ci', ref: 'org/repo#1' } } };
}
function mutate(input: ReturnType<typeof creation>) {
  input.runId = 'run-0002';
  input.eventId = 'changed';
  input.payload.maxAttempts = 3;
  input.payload.signal.ref = 'changed';
}

await test('validation detaches the envelope, payload and signal in both directions', () => {
  const original = creation();
  const copy = validateEvent(original);
  assert.deepEqual(copy, original);
  mutate(original);
  assert.deepEqual(copy, creation());
  const before = structuredClone(original);
  assert.equal(copy.type, 'RUN_CREATED');
  if (!Object.isFrozen(copy)) Object.assign(copy, { runId: 'run-0003' });
  if (!Object.isFrozen(copy.payload)) Object.assign(copy.payload, { maxAttempts: 4 });
  if (!Object.isFrozen(copy.payload.signal)) Object.assign(copy.payload.signal, { ref: 'other' });
  assert.deepEqual(original, before);
});

await test('applyEvent snapshots the input before later mutations', () => {
  const input = creation();
  const state = applyEvent(null, input);
  const before = structuredClone(state);
  mutate(input);
  assert.deepEqual(state, before);
});

await test('malformed events retain a valid sequence even if copying fails', () => {
  for (const read of Object.values(readers)) {
    for (const input of [{ ...created, sequence: 37, runId: '' }, { ...created, sequence: 37, payload: 1n }]) {
      rejects(() => read(input), 'MALFORMED_EVENT', 37);
    }
  }
});

for (const [label, input] of [
  ['absent', Object.fromEntries(Object.entries(created).filter(([key]) => key !== 'sequence'))],
  ...['1', null, undefined, -0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1].map(sequence =>
    [Object.is(sequence, -0) ? '-0' : JSON.stringify(String(sequence)), { ...created, sequence }] as const),
] as const) {
  await test(`malformed sequence ${label} is omitted from RunError`, () => {
    for (const read of Object.values(readers)) {
      let caught: unknown;
      rejects(() => {
        try { return read(input); } catch (error) { caught = error; throw error; }
      }, 'MALFORMED_EVENT');
      assert.ok(caught instanceof RunError);
      assert.equal(caught.sequence, undefined);
    }
  });
}
