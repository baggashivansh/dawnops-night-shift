// Harness (Cursor-authored): assemble quality-gate.json from the canonical summary and external tool results.
// Usage: node spikes/m5-demo/build-quality-gate.ts <run-dir> <sonar-dir> <vortex.json|-> <out.json> <source-git-sha>
// All decisions are made by the product code (src/quality); this script only reads files and writes the result.
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildQualityGate } from '../../src/quality/gate.ts';
import { parseSonarResult } from '../../src/quality/sonar.ts';
import { parseMorningSummary } from '../../src/summary/morning.ts';

const [runDir, sonarDir, vortexPath, outPath, sourceSha] = process.argv.slice(2);
if (!runDir || !sonarDir || !vortexPath || !outPath || !sourceSha) throw new Error('usage: build-quality-gate.ts <run-dir> <sonar-dir> <vortex.json|-> <out.json> <source-git-sha>');
const summary = parseMorningSummary(await readFile(join(resolve(runDir), 'morning-summary.json'), 'utf8'));
const read = async (path: string): Promise<unknown> => readFile(path, 'utf8').then(text => JSON.parse(text) as unknown, () => undefined);
const candidateSha = summary.candidate?.candidateSha ?? '';
const sonar = [
  parseSonarResult(await read(join(resolve(sonarDir), 'sonar-candidate.json')), { expectedSha: candidateSha, subject: 'candidate' }),
  parseSonarResult(await read(join(resolve(sonarDir), 'sonar-dawnops-source.json')), { expectedSha: sourceSha, subject: 'dawnops-source' }),
];
const vortex = vortexPath === '-' ? undefined : await read(resolve(vortexPath));
const gate = buildQualityGate({ summary, sonar, vortex: vortex as never });
await writeFile(resolve(outPath), JSON.stringify(gate, null, 2) + '\n');
console.log(`overall=${gate.overall} blockedBy=${gate.blockedBy.join(',') || '-'} optionalUnavailable=${gate.optionalUnavailable.join(',') || '-'}`);
