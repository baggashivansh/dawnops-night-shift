import { lstat, readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { buildQualityGate } from '../quality/gate.ts';
import { parseSonarResult } from '../quality/sonar.ts';
import { parseVortexResult } from '../quality/vortex.ts';
import type { MorningSummary } from '../summary/morning.ts';
import { nullable, one } from '../verify/schema.ts';
import { commit, record } from '../quality/schema.ts';

interface Inputs { schemaVersion: 1; sonarDir: string; vortexPath: string | null; sourceSha: string }
function relative(value: unknown) {
  return typeof value === 'string' && !isAbsolute(value) && value.split('/').every(part => /^[\w.-]+$/.test(part) && part !== '..' && part !== '.');
}
const valid = record({ schemaVersion: one(1), sonarDir: relative, vortexPath: nullable(relative), sourceSha: commit });

export function missing(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

async function read(root: string, path: string) {
  if (!relative(path)) throw new Error('QUALITY_INPUTS_INVALID');
  let file = root;
  try {
    for (const part of path.split('/')) {
      file = join(file,part);
      if ((await lstat(file)).isSymbolicLink()) throw new Error('QUALITY_INPUTS_INVALID');
    }
    if (!(await lstat(file)).isFile()) throw new Error('QUALITY_INPUTS_INVALID');
    return await readFile(file,'utf8');
  } catch (error) {
    if (missing(error)) return undefined;
    throw error;
  }
}

function parse(text: string) {
  try {
    const value: unknown = JSON.parse(text);
    if (valid(value)) return value as Inputs;
  } catch { /* reject malformed configuration below */ }
  throw new Error('QUALITY_INPUTS_INVALID');
}

export async function qualityGate(root: string, summary: MorningSummary, path = 'evidence/final/quality-inputs.json') {
  const text = await read(root,path);
  if (text === undefined) return buildQualityGate({ summary, sonar: [], vortex: parseVortexResult() });
  const { sonarDir, sourceSha, vortexPath } = parse(text);
  const candidate = await read(root,join(sonarDir,'sonar-candidate.json'));
  const source = await read(root,join(sonarDir,'sonar-dawnops-source.json'));
  const sonar = [
    parseSonarResult(candidate,{ subject: 'candidate', expectedSha: summary.candidate?.candidateSha ?? '' }),
    parseSonarResult(source,{ subject: 'dawnops-source', expectedSha: sourceSha })
  ];
  const vortex = parseVortexResult(vortexPath ? await read(root,vortexPath) : undefined);
  return buildQualityGate({ summary, sourceSha, sonar, vortex });
}
