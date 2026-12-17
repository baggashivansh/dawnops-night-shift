import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Boundary } from '../../../src/workflow/hooks.ts';
import { bytes, candidate, effects, id, ledgerAt } from '../workflow/helpers.ts';
import { child, crash, golden, snapshot } from './helpers.ts';

const matrix = [
  ['happy', 'before-step', 'implement:1'],
  ['happy', 'after-step-started', 'investigate', 'implement:1', 'verify:1'],
  ['happy', 'after-effect', 'investigate', 'plan', 'implement:1', 'verify:1'],
  ['happy', 'after-step-completed', 'create', 'investigate', 'plan', 'implement:1', 'verify:1'],
  ['happy', 'awaiting-review', 'finalize'],
  ['verify-fails-once', 'after-step-started', 'implement:2'],
  ['verify-fails-once', 'after-effect', 'implement:2'],
  ['verify-fails-once', 'after-step-completed', 'verify:1'],
  ['attempts-exhausted', 'after-step-completed', 'terminal'],
  ['blocked-then-ok', 'after-step-completed', 'terminal'],
] as const satisfies readonly (readonly [string, Boundary, ...string[]])[];

await describe('stub SIGKILL recovery vs uninterrupted process', { concurrency: 3 }, () => {
  const references = new Map<string, ReturnType<typeof golden>>();
  for (const [scenario, boundary, ...steps] of matrix) for (const step of steps) {
    void test(`${scenario} ${boundary} ${step}`, async t => {
      const root = await crash(t, scenario, boundary, step);
      const ledger = await ledgerAt(root);
      const interrupted = await ledger.read(id);
      const inert = step === 'terminal' || boundary === 'awaiting-review';
      const before = inert ? await bytes(root) : null;
      if (boundary === 'after-effect') {
        assert.equal((await effects(root)).at(-1)?.key, step);
        const prior = step === 'plan' ? 'investigate:completed' : `${step}:started`;
        assert.equal(interrupted.events.at(-1)?.eventId, `${id}:${prior}`);
      }
      if (boundary === 'after-step-started') assert.equal(interrupted.events.at(-1)?.eventId, `${id}:${step}:started`);
      if (boundary === 'before-step') assert.equal(interrupted.state.status, 'PLANNED');
      if (boundary === 'after-step-completed' && !inert) {
        const suffixes: Record<string, string> = { create: 'created', investigate: 'investigate:completed', plan: 'plan:created',
          'implement:1': 'implement:1:completed', 'verify:1': scenario === 'happy' ? 'verify:1:passed' : 'verify:1:failed' };
        const suffix = suffixes[step];
        assert.ok(suffix);
        assert.equal(interrupted.events.at(-1)?.eventId, `${id}:${suffix}`);
      }
      const resumed = await child(root, 'resume', scenario);
      if (!inert && interrupted.state.status !== 'AWAITING_REVIEW') assert.equal(resumed, true);
      if (before) assert.deepEqual(await bytes(root), before);
      const actual = await snapshot(root);
      const reference = references.get(scenario) ?? golden(t, scenario);
      references.set(scenario, reference);
      assert.deepEqual(actual, await reference);
      const status = scenario === 'attempts-exhausted' ? 'FAILED' : scenario === 'blocked-then-ok' ? 'BLOCKED' : 'AWAITING_REVIEW';
      assert.equal(actual.state.status, status);
      if (inert) assert.equal(interrupted.state.status, status);
      if (status === 'AWAITING_REVIEW') {
        assert.equal(actual.state.verified?.candidateSha, candidate(scenario === 'happy' ? 1 : 2));
        assert.equal(actual.state.decision, null);
      }
    });
  }
});
