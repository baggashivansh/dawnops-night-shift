import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextOccurrence, parseTimeOfDay, runScheduled, waitUntil } from '../../../src/schedule/schedule.ts';

void test('strict local schedule and rollover', () => {
  assert.deepEqual(parseTimeOfDay('23:59'), { hours: 23, minutes: 59 });
  for (const bad of ['2:00','24:00','12:60','12:00 ','-1:30']) assert.throws(() => parseTimeOfDay(bad), /INVALID_TIME/);
  const now = new Date(2026,11,31,12,30,5);
  assert.deepEqual(nextOccurrence(now,'12:30'), new Date(2027,0,1,12,30));
  assert.deepEqual(nextOccurrence(now,'00:00'), new Date(2027,0,1));
  assert.deepEqual(nextOccurrence(now,'12:31'), new Date(2026,11,31,12,31));
  assert.deepEqual(nextOccurrence(new Date(2026,3,30,12),'11:30'), new Date(2026,4,1,11,30));
});

void test('wait rechecks wall clock and abort', async () => {
  let time = 0;
  const now = () => new Date(time);
  const slices: number[] = [];
  await waitUntil(new Date(100), { now, pollMs: 30, sleep: ms => {
    slices.push(ms);
    time += 95;
    return Promise.resolve();
  } });
  assert.deepEqual(slices,[30,5]);
  const controller = new AbortController();
  await assert.rejects(waitUntil(new Date(300), { now, signal: controller.signal, sleep: () => {
    controller.abort();
    return Promise.resolve();
  } }), /SCHEDULE_ABORTED/);
});

void test('dry run never dispatches', async () => {
  const lines: string[] = [];
  await runScheduled({ at: '12:30', mode: 'real', outDir: 'unused', dryRun: true, log: line => lines.push(line),
    deps: { now: () => new Date(2026,1,1), runDemo: () => assert.fail(), sleep: () => assert.fail() } });
  assert.match(lines.join(''), /12:30:00[+-]\d\d:\d\d.*awake/);
});
