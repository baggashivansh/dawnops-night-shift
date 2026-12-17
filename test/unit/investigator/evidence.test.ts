import assert from 'node:assert/strict';
import { open, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildFacts, createEvidenceSink, factsDigest, type Evidence } from '../../../src/investigator/evidence.ts';
import { id, now, temp } from '../ledger/helpers.ts';
import { evidence, file, hash, output } from './helpers.ts';

await test('canonical facts and atomic private evidence', async t => {
  const root = await temp(t);
  const fixture = { name: 'demo', treeSha256: hash('tree') };
  const checkSha256 = hash('script');
  const { schemaVersion, checkId, cases } = output(true);
  const canonical = { schemaVersion, kind: 'regression-investigation', checkId, checkSha256, fixture, verdict: 'issue', cases };
  const facts = buildFacts({ cases: cases.map(({ expected, observed, id, pass }) => ({ pass, id, observed,
    expected: { totalCents: expected.totalCents, ...Object.fromEntries(Object.entries(expected)) } as typeof expected })),
    checkId, schemaVersion }, checkSha256, { treeSha256: fixture.treeSha256, name: fixture.name });
  assert.equal(JSON.stringify(facts), JSON.stringify(canonical));
  const factsSha256 = hash(JSON.stringify(canonical));
  assert.equal(factsDigest(facts), factsSha256);
  assert.equal(factsDigest({ cases, fixture, checkSha256, checkId, schemaVersion, kind: facts.kind, verdict: facts.verdict }), factsSha256);
  const data: Evidence = { facts, factsSha256, inspectedAt: now().toISOString(), durationMs: 8,
    command: { runtime: 'node', script: 'checks/checkout-total', argv: ['demo'] } };
  const sink = createEvidenceSink(root);
  await assert.rejects(() => sink.write('../escape', data));
  await assert.rejects(() => sink.write('short', data));
  await sink.write(id, data);
  assert.deepEqual(await evidence(root), data);
  const old = await open(file(root), 'r');
  try {
    const replacement = { ...data, durationMs: 18, inspectedAt: new Date(0).toISOString() };
    await sink.write(id, replacement);
    assert.deepEqual(await evidence(root), replacement);
    assert.deepEqual(JSON.parse(await old.readFile('utf8')), data);
    assert.equal((await stat(file(root))).mode & 0o777, 0o600);
    assert.deepEqual(await readdir(join(root, id)), ['investigation.json']);
  } finally { await old.close(); }
});
