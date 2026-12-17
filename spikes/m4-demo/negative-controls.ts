// Cursor-authored M4 negative-control demonstration (not product code, not Tirion output).
// Usage: node spikes/m4-demo/negative-controls.ts <out.json>
// Builds REAL candidates on disk from the synthetic fixtures with the M3 workspace/policy/identity code (no model,
// no worker), applies hand-made candidate edits, and runs the REAL M4 verifier on each. Records the outcomes.
// Control B uses a hand-made correct candidate (the clean source), NOT Tirion output; the Tirion-produced
// candidate is verified in the canonical run.
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInvestigator } from '../../src/investigator/investigator.ts';
import { inspectFixture } from '../../src/investigator/fixture.ts';
import { candidateIdentity, computePatchSha256, evaluatePatch, snapshotTree } from '../../src/repair/index.ts';
import { createCandidateWorkspace } from '../../src/repair/workspace.ts';
import { pinChecks, verifyCandidate, type VerifierConfig } from '../../src/verify/index.ts';

const outFile = resolve(process.argv[2] ?? '');
if (!process.argv[2]) throw new Error('usage: negative-controls.ts <out.json>');
const repo = resolve(import.meta.dirname, '../..');
const scratch = await realpath(await mkdtemp(join(tmpdir(), 'dawnops-m4-controls-')));
const fixturesRoot = join(scratch, 'fixtures');
await cp(join(repo, 'fixtures/checkout-regression'), join(fixturesRoot, 'checkout-regression'), { recursive: true });
const fixtureName = 'checkout-regression/broken';
const evidenceRoot = join(scratch, 'evidence');
const workRoot = join(scratch, 'work');
const verifyRoot = join(scratch, 'verify');
const pins = pinChecks();
const cleanSource = await readFile(join(fixturesRoot, 'checkout-regression/clean/src/checkout.ts'), 'utf8');
const brokenSource = await readFile(join(fixturesRoot, fixtureName, 'src/checkout.ts'), 'utf8');
const investigate = createInvestigator({ fixturesRoot, fixtureName, evidenceRoot, now: () => new Date() });
const baseConfig: VerifierConfig = {
  authoritative: { fixturesRoot, fixtureName }, workRoot, verifyRoot, evidenceRoot, checks: pins, now: () => new Date(),
};

interface Control {
  label: string;
  expectation: string;
  edit: (source: string) => string;
  afterBinding?: (dir: string) => Promise<void>;
  config?: Partial<VerifierConfig>;
  wrongSha?: boolean;
}
const flipByte = async (dir: string) => {
  const file = join(dir, 'src/checkout.ts');
  await writeFile(file, (await readFile(file, 'utf8')) + '// tampered after binding\n');
};
const controls: Control[] = [
  { label: 'A-original-broken-candidate', expectation: 'failed REGRESSION_STILL_FAILING', edit: () => brokenSource },
  { label: 'A2-comment-only-candidate', expectation: 'failed REGRESSION_STILL_FAILING', edit: () => brokenSource + '// harmless comment\n' },
  { label: 'B-correct-repair', expectation: 'ok', edit: () => cleanSource },
  { label: 'C-mutated-after-identity-binding', expectation: 'blocked CANDIDATE_CHANGED (no check executed)', edit: () => cleanSource, afterBinding: flipByte },
  {
    label: 'C2-mutated-between-regression-and-suite', expectation: 'blocked CANDIDATE_CHANGED (no pass accepted)', edit: () => cleanSource,
    config: { hooks: { afterRegression: async () => { await flipByte(currentDir()); } } },
  },
  {
    label: 'C3-mutated-after-both-checks', expectation: 'blocked CANDIDATE_CHANGED (no pass accepted)', edit: () => cleanSource,
    config: { hooks: { afterSuite: async () => { await flipByte(currentDir()); } } },
  },
  {
    label: 'D-fixes-target-but-breaks-rounding', expectation: 'failed SUITE_FAILED (regression passes)',
    edit: () => cleanSource.replace('Math.round(natural(taxable * 8) / 100)', 'Math.floor(natural(taxable * 8) / 100)'),
  },
  { label: 'E-identity-of-a-different-candidate', expectation: 'blocked CANDIDATE_CHANGED', edit: () => cleanSource, wrongSha: true },
  {
    label: 'F-trusted-check-replaced', expectation: 'blocked CHECK_REPLACED', edit: () => cleanSource,
    config: { checks: { ...pins, suite: { ...pins.suite, sha256: '0'.repeat(64) } } },
  },
];
let activeDir = '';
function currentDir(): string { return activeDir; }

const results = [];
for (const [index, control] of controls.entries()) {
  const runId = `m4-control-${String(index)}`;
  await investigate({ runId, attempt: 1, blockCycles: 0 });
  const attemptDir = join(workRoot, runId, 'attempt-1');
  await mkdir(join(workRoot, runId), { recursive: true });
  const ws = await createCandidateWorkspace({ fixturesRoot, fixtureName, attemptDir });
  await writeFile(join(ws.dir, 'src/checkout.ts'), control.edit(brokenSource), { mode: 0o600 });
  const decision = evaluatePatch(ws.baseline, await snapshotTree(ws.dir));
  const post = await inspectFixture(attemptDir, 'candidate');
  const identity = candidateIdentity({
    preTreeSha256: ws.preTreeSha256, postTreeSha256: post.treeSha256,
    patchSha256: computePatchSha256(decision.changes), changedPaths: decision.changes.map(c => c.path),
  });
  await writeFile(join(attemptDir, 'candidate.json'), JSON.stringify({ identity }) + '\n', { mode: 0o600 });
  if (control.afterBinding) await control.afterBinding(ws.dir);
  activeDir = ws.dir;
  const candidateSha = control.wrongSha ? 'f'.repeat(64) : identity.candidateSha;
  const outcome = await verifyCandidate({ ...baseConfig, ...control.config }, { runId, attempt: 1, candidateSha });
  const evidence = JSON.parse(await readFile(join(verifyRoot, runId, 'attempt-1/verification.json'), 'utf8')) as {
    facts: { verdict: string; regression: { passCount: number; caseCount: number } | null; suite: { passCount: number; caseCount: number } | null; previouslyFailingNowPass: boolean | null; freeze: unknown };
    factsSha256: string;
  };
  results.push({
    label: control.label, expectation: control.expectation, outcome: outcome.outcome,
    reasonCode: 'reasonCode' in outcome ? outcome.reasonCode : null,
    candidateSha: identity.candidateSha, verdict: evidence.facts.verdict,
    regression: evidence.facts.regression === null ? null : `${String(evidence.facts.regression.passCount)}/${String(evidence.facts.regression.caseCount)}`,
    suite: evidence.facts.suite === null ? null : `${String(evidence.facts.suite.passCount)}/${String(evidence.facts.suite.caseCount)}`,
    previouslyFailingNowPass: evidence.facts.previouslyFailingNowPass, freeze: evidence.facts.freeze, evidenceDigest: evidence.factsSha256,
  });
}
await writeFile(outFile, JSON.stringify({ pins: { regression: pins.regression.sha256, suite: pins.suite.sha256 }, results }, null, 2) + '\n');
for (const r of results) console.log(`${r.label}: ${r.outcome} ${r.reasonCode ?? ''} reg=${String(r.regression)} suite=${String(r.suite)} [expected: ${r.expectation}]`);
await rm(scratch, { recursive: true, force: true });
