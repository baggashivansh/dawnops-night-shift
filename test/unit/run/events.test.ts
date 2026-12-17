import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HUMAN_EVENT_TYPES, validateEvent } from '../../../src/run/events.ts';
import { replay } from '../../../src/run/state.ts';
import { event, payloads, rejects, types } from './helpers.ts';

const created = event('RUN_CREATED');
function malformed(input: unknown) {
  rejects(() => validateEvent(input), 'MALFORMED_EVENT');
  rejects(() => replay([input]), 'MALFORMED_EVENT');
}

await test('valid schemas, leap day, identifier and budget boundaries', () => {
  for (const type of types) assert.deepEqual(validateEvent(event(type)), event(type));
  for (const maxAttempts of [1, 5]) {
    const input = { ...event('RUN_CREATED', 1, { maxAttempts, signal: {
      kind: 'a'.repeat(64), ref: '#'.repeat(200),
    } }), runId: 'r'.repeat(64), eventId: 'a'.repeat(128) };
    assert.deepEqual(validateEvent(input), input);
  }
});

await test('missing, extra and wrongly typed envelope, signal and payload fields', () => {
  for (const value of [null, [], true, 1, 'event', { ...created, log: 'x' }]) malformed(value);
  function checkFields(record: object, wrap: (input: unknown) => unknown) {
    for (const key of Object.keys(record)) {
      const rest = Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
      malformed(wrap(rest));
      malformed(wrap({ ...record, [key]: false }));
    }
    malformed(wrap({ ...record, message: 'free text' }));
    malformed(wrap([]));
    malformed(wrap(null));
  }
  checkFields(created, input => input);
  checkFields(payloads.RUN_CREATED.signal, signal => event('RUN_CREATED', 1, { signal }));
  for (const type of types) checkFields(payloads[type], payload => ({ ...event(type), payload }));
});

await test('invalid formats, ranges, oversized events and non-calendar timestamps', () => {
  for (const [key, values] of Object.entries({
    schemaVersion: [0, 2, '1'], sequence: [0, -1, 1.5, '1'],
    eventId: ['', '_bad', 'a/b', 'x'.repeat(129)], runId: ['short', 'Run-0001', '../run-1', '-run0001', 'a'.repeat(65)],
    timestamp: ['2027-02-29T00:00:00.000Z', '2026-04-31T00:00:00.000Z', '2026-12-17T24:00:00.000Z',
      '2026-12-17T00:00:00Z', '2026-12-17T00:00:00.000+00:00', '2026-12-17T00:00:60.000Z'],
  })) for (const value of values) malformed({ ...created, [key]: value });
  for (const maxAttempts of [0, 6, 1.5]) malformed(event('RUN_CREATED', 1, { maxAttempts }));
  for (const kind of ['2bad', 'bad kind', 'x'.repeat(65)]) malformed(event('RUN_CREATED', 1, { signal: { kind, ref: 'a' } }));
  for (const ref of ['', 'a b', 'x'.repeat(201), 'x'.repeat(8193)]) malformed(event('RUN_CREATED', 1, { signal: { kind: 'ci', ref } }));
  for (const type of types) {
    const invalid = { candidateSha: ['a'.repeat(41), 'A'.repeat(40), 'z'.repeat(64)],
      evidenceDigest: ['a'.repeat(63), 'F'.repeat(64)], planDigest: ['bad', 'Z'.repeat(64)],
      actor: ['', '@ada', 'a'.repeat(65)], reasonCode: ['A', 'lowercase', 'A'.repeat(65)], attempt: [0, -1, 1.5] };
    for (const [key, values] of Object.entries(invalid)) {
      if (key in payloads[type]) for (const value of values) malformed(event(type, 1, { [key]: value }));
    }
  }
});

await test('unknown event type, including synthetic AWAITING_REVIEW, is never ignored', () => {
  for (const type of ['AWAITING_REVIEW', 'FUTURE_EVENT', 'constructor']) {
    const input = { ...created, type };
    rejects(() => validateEvent(input), 'UNKNOWN_EVENT_TYPE', 1);
    rejects(() => replay([input]), 'UNKNOWN_EVENT_TYPE', 1);
  }
});

await test('exactly four human event types; reserved actors cannot spoof them', () => {
  assert.deepEqual(new Set(HUMAN_EVENT_TYPES), new Set(['HUMAN_APPROVED', 'HUMAN_REJECTED', 'RUN_RESUMED', 'RUN_CANCELLED']));
  for (const type of HUMAN_EVENT_TYPES) {
    for (const name of ['system', 'dawnops', 'omega', 'tirion', 'machine', 'bot', 'auto', 'automation', 'workflow']) {
      for (const actor of [name, name.toUpperCase()]) malformed(event(type, 1, { actor }));
    }
  }
});

await test('secret-shaped values rejected even in nested or otherwise invalid strings', () => {
  const suffix = 'X'.repeat(36);
  for (const ref of [...Array.from('pousr', letter => `gh${letter}_${suffix}`), `sk-${suffix}`,
    'eyJhbGciOiJub25lIn0.eyJ0ZXN0IjoxfQ.signature', '-----BEGIN PRIVATE KEY-----', `AKIA${'X'.repeat(16)}`]) {
    for (const input of [{ ...created, eventId: ref }, event('RUN_CREATED', 1, { signal: { kind: 'ci', ref } }),
      event('RUN_RESUMED', 1, { actor: ref })]) rejects(() => validateEvent(input), 'SECRET_SHAPED_VALUE', 1);
  }
});
