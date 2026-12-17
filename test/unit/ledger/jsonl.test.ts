import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_EVENTS_PER_RUN, MAX_LEDGER_BYTES, MAX_LINE_BYTES, parseLedger, serializeEvent } from '../../../src/ledger/jsonl.ts';
import { validateEvent, type RunErrorCode } from '../../../src/run/events.ts';
import { event } from '../run/helpers.ts';
import { id, line, throwsWith } from './helpers.ts';

const first = event('RUN_CREATED');
const prefix = line(first);
const parse = (bytes: Uint8Array) => parseLedger(bytes, id);
await test('fixed envelope order, compact round trip, no replay in parser', () => {
  const { schemaVersion, eventId, runId, sequence, type, timestamp, payload } = first;
  const encoded = serializeEvent(validateEvent({ payload, timestamp, type, sequence, runId, eventId, schemaVersion }));
  assert.equal(encoded, line({ schemaVersion, eventId, runId, sequence, type, timestamp, payload }));
  const bytes = Buffer.from(encoded + prefix);
  assert.deepEqual(parse(bytes), { events: [first, first], committedBytes: bytes.length, tornTail: null });
});

const body = prefix.trimEnd();
const cases: [string, string | Buffer, RunErrorCode?][] = [
  ['invalid UTF-8', Buffer.from([0xff, 10])], ['BOM', '\ufeff' + prefix], ['NUL', body + '\0\n'],
  ['empty', '\n'], ['CRLF', body + '\r\n'], ['space', ' ' + prefix],
  ['duplicate key', '{"schemaVersion":1,' + prefix.slice(1)], ['scalar', '42\n'], ['null', 'null\n'],
  ['array', '[]\n'], ['garbage', body + 'x\n'], ['oversized', line({ ...first, payload: 'x'.repeat(8193) })],
  ['unknown', line({ ...first, type: 'OTHER' }), 'UNKNOWN_EVENT_TYPE'],
  ['schema', line({ ...first, payload: { private: 'ledger-canary' } }), 'MALFORMED_EVENT'],
  ['wrong run', line({ ...first, runId: 'run-0002' })], ['bad JSON', '{\n'],
];
for (const [name, bad, code] of cases) {
  await test('corrupt committed line: ' + name, () => {
    const bytes = Buffer.concat([Buffer.from(prefix), Buffer.from(bad), Buffer.from(prefix)]);
    throwsWith(() => parse(bytes), 'LEDGER_CORRUPT', 2, code, 'ledger-canary');
  });
}
await test('all partial byte cuts including incomplete UTF-8 and missing LF', () => {
  const start = Buffer.from(prefix);
  for (const last of [line(event('INVESTIGATION_STARTED', 2)), line({ note: '雪' })]) {
    const bytes = Buffer.from(last);
    for (let cut = 0; cut < bytes.length; cut++) {
      assert.deepEqual(parse(Buffer.concat([start, bytes.subarray(0, cut)])), {
        events: [first], committedBytes: start.length, tornTail: cut ? { offset: start.length, bytes: cut } : null,
      });
    }
  }
});
await test('fragment only', () => {
  assert.deepEqual(parse(Buffer.from(body)), { events: [], committedBytes: 0, tornTail: { offset: 0, bytes: body.length } });
});
await test('event cap independent of ordering', () => {
  assert.deepEqual([MAX_LINE_BYTES, MAX_EVENTS_PER_RUN, MAX_LEDGER_BYTES], [8193, 1000, 8388608]);
  throwsWith(() => parse(Buffer.from(prefix.repeat(1001))), 'LEDGER_CORRUPT', 1001);
  assert.equal(parse(Buffer.from(prefix.repeat(1000))).events.length, 1000);
});
await test('byte cap includes tail', () => {
  throwsWith(() => parse(Buffer.alloc(MAX_LEDGER_BYTES + 1)), 'LEDGER_CORRUPT');
  assert.equal(parse(Buffer.alloc(MAX_LEDGER_BYTES)).committedBytes, 0);
});
