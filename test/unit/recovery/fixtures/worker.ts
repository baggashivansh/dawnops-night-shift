import assert from 'node:assert/strict';
import { join } from 'node:path';
import { approve, reject } from '../../../../src/workflow/review.ts';
import type { Scenario } from '../../../../src/workflow/stages.ts';
import { resumeRun, startRun, type WorkflowDeps } from '../../../../src/workflow/workflow.ts';
import { actor, depsAt, effectsPath, id, input, ledgerAt } from '../../workflow/helpers.ts';

const [root, mode, scenario, boundary, step, control] = process.argv.slice(2);
assert.ok(root && mode && scenario);
const scenarios: readonly Scenario[] = ['happy', 'verify-fails-once', 'attempts-exhausted', 'blocked-then-ok'];
const stub = scenarios.find(s => s === scenario);
assert.ok(stub);
function kill() { process.kill(process.pid, 'SIGKILL'); }
if (mode === 'approve' || mode === 'reject') {
  assert.ok(boundary && step);
  const binding = { actor, candidateSha: boundary, evidenceDigest: step };
  const ledger = await ledgerAt(root);
  if (mode === 'approve') {
    await approve(ledger, id, binding);
    if (control === 'kill-approved') kill();
  } else await reject(ledger, id, { ...binding, reasonCode: 'UNSAFE' });
} else {
  const deps: WorkflowDeps = await depsAt(root, stub);
  deps.hooks = { at(point, key) { if (point === boundary && key === step) kill(); } };
  if (control === 'naive' || control === 'blind') {
    const { NaiveEffectStore } = await import('../negative-control.test.ts');
    deps.effects = new NaiveEffectStore(effectsPath(root));
    // Deliberately forget prior history, but keep the same external effects.
    if (control === 'blind' && mode === 'resume') deps.ledger = await ledgerAt(join(root, 'empty-ledger'));
  }
  const result = mode === 'start' || control === 'blind' ? await startRun(deps, input) : await resumeRun(deps, id);
  console.log(JSON.stringify(result));
}
