import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { createNightWatchStages } from '../../../src/investigator/index.ts';
import { resumeBlocked } from '../../../src/workflow/review.ts';
import { resumeRun, startRun } from '../../../src/workflow/workflow.ts';
import { actor, bytes, effects, eventsPath, id, input, setup } from '../workflow/helpers.ts';
import { config, ctx, evidence, hash, output } from './helpers.ts';

const stopAt = 'PLANNED' as const;
const start = [['RUN_CREATED', 'created'], ['INVESTIGATION_STARTED', 'investigate:started']];
const history = (runId: string, rows: string[][]) => rows.map(([type, suffix]) => [type, `${runId}:${String(suffix)}`]);
await test('night watch isolates PLANNED and CLEAN histories', async t => {
  const options = await config(t);
  const stages = createNightWatchStages(options);
  const deps = { ...await setup(t), stages, stopAt };
  const result = await startRun(deps, input);
  assert.equal(result.state.status, 'PLANNED');
  assert.equal(result.state.investigationCompleted, true);
  assert.equal(result.state.planDigest, hash(`m2-plan-stub:${id}`));
  assert.equal(result.halted, true);
  const { events } = await deps.ledger.read(id);
  assert.deepEqual(events.map(e => [e.type, e.eventId]), history(id, [...start,
    ['INVESTIGATION_COMPLETED', 'investigate:completed'], ['PLAN_CREATED', 'plan:created']]));
  const saved = await evidence(options.evidenceRoot);
  assert.deepEqual(events[2]?.payload, { evidenceDigest: saved.factsSha256 });
  const text = await readFile(eventsPath(deps.root), 'utf8');
  for (const item of output(true).cases) {
    assert.ok(!text.includes(item.id));
    for (const n of [...Object.values({ ...item.expected }), ...Object.values({ ...item.observed })]) {
      assert.doesNotMatch(text, new RegExp(`:${String(n)}[,}]`));
    }
  }
  assert.doesNotMatch(text, /checkout|broken|clean|\/|expected|observed/);
  const before = await bytes(deps.root);
  const clean = { ...await setup(t), stages: createNightWatchStages(await config(t, 'clean')), stopAt };
  const runId = 'run-0002';
  const other = await startRun(clean, { ...input, runId });
  assert.equal(other.state.status, 'CLEAN');
  assert.equal(other.state.terminal, true);
  assert.deepEqual((await clean.ledger.read(runId)).events.map(e => [e.type, e.eventId]),
    history(runId, [...start, ['NO_ISSUE_FOUND', 'investigate:clean']]));
  assert.deepEqual((await effects(clean.root)).map(e => e.key), ['investigate']);
  assert.equal((await resumeRun(deps, id)).halted, true);
  assert.deepEqual(await bytes(deps.root), before);
  const blocked = { outcome: 'blocked', reasonCode: 'NOT_IMPLEMENTED_IN_M2' };
  assert.deepEqual(await stages.implement(ctx), blocked);
  assert.deepEqual(await stages.verify({ ...ctx, candidateSha: 'a'.repeat(40) }), blocked);
});
for (const reasonCode of ['RUNTIME_UNAVAILABLE', 'CHECK_TIMEOUT']) {
  await test(`night watch resumes ${reasonCode} without cached block`, async t => {
    const base = await setup(t);
    const options = await config(t);
    const checkPath = join(base.root, 'hang.mjs');
    await writeFile(checkPath, 'setInterval(()=>{},1000)');
    const failure = reasonCode === 'CHECK_TIMEOUT' ? { checkPath, timeoutMs: 500 } : { nodePath: join(base.root, 'missing') };
    const deps = { ...base, stopAt, stages: createNightWatchStages({ ...options, ...failure }) };
    const result = await startRun(deps, input);
    assert.equal(result.state.status, 'BLOCKED');
    assert.equal(result.state.blocked?.reasonCode, reasonCode);
    const { events } = await deps.ledger.read(id);
    assert.deepEqual(events.map(e => [e.type, e.eventId]), history(id, [...start, ['RUN_BLOCKED', 'terminal:RUN_BLOCKED:1']]));
    assert.deepEqual(events[2]?.payload, { reasonCode });
    assert.equal((await bytes(base.root))[1]?.length ?? 0, 0);
    await resumeBlocked(base.ledger, id, { actor });
    const resumed = await resumeRun({ ...deps, stages: createNightWatchStages(options) }, id);
    assert.equal(resumed.state.status, 'PLANNED');
    const rows = await effects(base.root);
    assert.deepEqual(rows.map(r => r.key), ['investigate', 'plan']);
    assert.deepEqual(rows[0]?.result, { outcome: 'issue', evidenceDigest: (await evidence(options.evidenceRoot)).factsSha256 });
  });
}
