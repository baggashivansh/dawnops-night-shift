import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCheckOutput, CheckOutputError } from '../../../src/investigator/result.ts';
import { line } from '../ledger/helpers.ts';
import { output } from './helpers.ts';

await test('canonical check protocol and strict rejection matrix', () => {
  const good = output(true);
  const raw = line(good);
  assert.deepEqual(parseCheckOutput(raw), good);
  const first = good.cases[0];
  assert.ok(first);
  const cases = (...cases: unknown[]) => line({ ...good, cases });
  const many = (count: number) => Array.from({ length: count }, (_, i) => ({ ...first, id: String(i) }));
  const oversized = cases(...many(32).map(c => ({ ...c, id: c.id.padStart(64, 'a') })));
  assert.ok(Buffer.byteLength(oversized) > 8192);
  for (const bad of [line({ ...good, extra: 0 }), line({ ...good, checkId: undefined }), line({ ...good, schemaVersion: 2 }),
    line({ ...good, checkId: 'Bad' }), cases(), cases(...many(33)), cases(first, first), cases({ ...first, id: 'a_b' }),
    cases({ ...first, pass: 'true' }), cases({ ...first, pass: false }), cases({ ...first, extra: true }),
    cases({ ...first, expected: { ...first.expected, taxCents: 1.5 }, pass: false }),
    cases({ ...first, observed: { ...first.observed, totalCents: undefined }, pass: false }),
    cases({ ...first, observed: { ...first.observed, extra: 0 }, pass: false }),
    raw.replace('{', '{"__proto__":{},'), raw.replace('{', '{"schemaVersion":1,'), raw.replace(':', ': '),
    oversized, raw.trimEnd(), raw + 'x', raw + '\n', raw.replace('\n', '\r\n'), 'null\n', '{\n']) {
    assert.throws(() => parseCheckOutput(bad), (e: unknown) => e instanceof CheckOutputError && Boolean(e.code));
  }
});
