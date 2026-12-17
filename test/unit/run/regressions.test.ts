import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateEvent } from '../../../src/run/events.ts';
import { replay } from '../../../src/run/state.ts';
import { event, rejects } from './helpers.ts';

function withRef(ref: string) {
  return event('RUN_CREATED', 1, { signal: { kind: 'ci', ref } });
}

const created = event('RUN_CREATED');
const awsSuffix = '0123456789ABCDEF';
for (const [name, input] of Object.entries({
  'kind task-failed': event('RUN_CREATED', 1, { signal: { kind: 'task-failed', ref: 'ci' } }),
  'ref org/disk-image#12': withRef('org/disk-image#12'),
  'eventId task-1': { ...created, eventId: 'task-1' },
  'eventId taskAKIA0123456789ABCDEF': { ...created, eventId: `taskAKIA${awsSuffix}` },
  'eventId disk-': { ...created, eventId: 'disk-' },
  'runId run-risk-0001': { ...created, runId: 'run-risk-0001' },
  'sk- with 19 characters': withRef(`sk-${'a'.repeat(19)}`),
  'ghp_ with 29 characters': withRef(`ghp_${'a'.repeat(29)}`),
  'AKIA with 15 characters': withRef(`AKIA${awsSuffix.slice(1)}`),
  'embedded sk- after a letter': withRef(`disk-${'a'.repeat(20)}`),
  'embedded ghp_ after a digit': withRef(`1ghp_${'a'.repeat(30)}`),
})) {
  await test(`accept ${name}`, () => {
    assert.deepEqual(validateEvent(input), input);
    assert.equal(replay([input]).status, 'QUEUED');
  });
}

for (const [name, token] of Object.entries({
  'sk- boundary': `sk-${'a'.repeat(20)}`,
  'project key': `sk-proj-${'a_9-'.repeat(10)}`,
  'ghp_ boundary': `ghp_${'a'.repeat(30)}`,
  gho_: `gho_${'A'.repeat(36)}`,
  ghs_: `ghs_${'A'.repeat(36)}`,
  ghu_: `ghu_${'A'.repeat(36)}`,
  ghr_: `ghr_${'A'.repeat(36)}`,
  'AWS boundary': `AKIA${awsSuffix}`,
  'colon separator': `x:sk-${'a'.repeat(24)}`,
  'slash separator': `x/ghp_${'a'.repeat(36)}`,
  'dash separator': `x-AKIA${awsSuffix}`,
  'PEM marker': '-----BEGIN',
  JWT: 'eyJabc.def.ghi',
})) {
  await test(`reject ${name} in signal and identifiers`, () => {
    // Identifiers cannot start with a dash or contain a slash; actors also exclude colons.
    const id = token.startsWith('-') ? `x${token}` : token.replace('/', '.');
    for (const input of [withRef(token), { ...created, eventId: id },
      event('RUN_RESUMED', 1, { actor: id.replace(':', '-') })]) {
      rejects(() => validateEvent(input), 'SECRET_SHAPED_VALUE', 1);
    }
  });
}
