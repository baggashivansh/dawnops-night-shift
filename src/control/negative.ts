import { candidate, text } from '../quality/schema.ts';
import { code, invalid } from '../verify/schema.ts';

const example = 'D-fixes-target-but-breaks-rounding';

function fail(): never {
  invalid('CONTROL_DATA_INVALID');
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail();
  return value as Record<string, unknown>;
}

function score(value: unknown) {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,8})\/[1-9]\d{0,8}$/.test(value)) fail();
  const [passed, total] = value.split('/');
  if (Number(passed) > Number(total)) fail();
  return { raw: value, pass: passed === total };
}

function parse(value: unknown) {
  const entry = record(value);
  const { label, outcome, reasonCode } = entry;
  if (typeof label !== 'string' || !text(label)) fail();
  if (outcome !== 'failed' && outcome !== 'blocked' && outcome !== 'ok') fail();
  if (reasonCode !== null && (typeof reasonCode !== 'string' || !code(reasonCode))) fail();
  if ((outcome === 'ok') !== (reasonCode === null)) fail();
  const regression = score(entry.regression);
  const suite = score(entry.suite);
  if (suite && !regression?.pass) fail();
  if (outcome === 'ok' && !suite?.pass) fail();
  if (outcome === 'failed' && (reasonCode === 'SUITE_FAILED' ? suite?.pass !== false :
    reasonCode !== 'REGRESSION_STILL_FAILING' || regression?.pass !== false)) fail();
  return { label, outcome, reasonCode, regression: regression?.raw ?? null, suite: suite?.raw ?? null };
}

function short(value: unknown) {
  if (typeof value !== 'string' || !candidate(value)) fail();
  return value.slice(0, 12);
}

export function negativeExample(input: unknown) {
  const { results } = record(input);
  if (!Array.isArray(results)) fail();
  const controls = results.map(parse);
  if (new Set(controls.map(item => item.label)).size !== controls.length) fail();
  const index = controls.findIndex(item => item.label === example);
  const selected = controls[index];
  const entry = record(results[index]);
  if (selected?.outcome !== 'failed' || selected.reasonCode !== 'SUITE_FAILED' || entry.verdict !== 'fail'
    || !selected.regression || !selected.suite) fail();
  return {
    label: 'CONTROLLED NEGATIVE EXAMPLE',
    explanation: 'This hand-made candidate changes rounding on the tax line to test the verifier. It is not part of the canonical run. No model produced it.',
    regression: { value: selected.regression.replace('/', ' / '), status: 'PASS' },
    suite: { value: selected.suite.replace('/', ' / '), status: 'FAIL' },
    verdict: 'REJECTED',
    reasonCode: selected.reasonCode,
    candidateShaShort: short(entry.candidateSha),
    evidenceDigestShort: short(entry.evidenceDigest),
    lesson: 'Making the original test green is not sufficient.',
    otherControls: controls.filter(item => item.label !== example)
  };
}
