import { chmod, link, lstat, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateQualityGate } from '../quality/gate.ts';
import { validateEvent } from '../run/events.ts';
import { replay } from '../run/state.ts';
import { parseMorningSummary, type MorningSummary } from '../summary/morning.ts';
import { receipts } from '../summary/receipts.ts';
import { parseVerificationEvidence } from '../verify/evidence.ts';
import { readReceipt } from '../verify/freeze.ts';
import { buildReportData, inconsistent } from './data.ts';
import { renderMorningReport } from './html.ts';

interface Options {runDir:string; qualityPath:string; outHtml:string; outData:string}
function eventSequence(record:unknown,summary:MorningSummary) {
  if (!record || typeof record!=='object' || !('runId' in record) || record.runId!==summary.runId
    || !('eventSequence' in record) || !Array.isArray(record.eventSequence)) inconsistent();
  const events = record.eventSequence.map((event:unknown)=>{
    if (!event || typeof event!=='object') inconsistent();
    return validateEvent({schemaVersion:1,runId:summary.runId,...event});
  });
  const state = replay(events);
  if (state.runId!==summary.runId || state.status!==summary.state.status || state.candidate?.attempt!==summary.state.attempt
    || state.candidate.sha!==summary.candidate?.candidateSha || (state.verified && state.verified.evidenceDigest!==summary.verification.evidenceDigest)) inconsistent();
  return events;
}
export async function loadReportData({runDir,qualityPath}:Pick<Options,'runDir'|'qualityPath'>) {
  const summary = parseMorningSummary(await readFile(join(runDir,'morning-summary.json'),'utf8'));
  const expectedCandidateSha = summary.candidate?.candidateSha ?? inconsistent();
  const attempt = summary.state.attempt ?? inconsistent();
  const {candidate} = await receipts(join(runDir,'attempt-'+String(attempt)),attempt,expectedCandidateSha);
  const verification = parseVerificationEvidence(await readReceipt(join(runDir,'verification.json')),{expectedCandidateSha});
  const events = eventSequence(await readReceipt(join(runDir,'run-summary.json')),summary);
  const quality = validateQualityGate(await readReceipt(qualityPath),summary);
  return buildReportData({summary,quality,events,verification,diff:candidate?.policy.diff ?? null});
}
async function destination(path:string) {
  const target = join(await realpath(dirname(resolve(path))),basename(path));
  const prefix = target+'.'+randomUUID();
  return {target,temp:prefix+'.tmp',backup:prefix+'.bak',saved:false,published:false};
}
type Output = Awaited<ReturnType<typeof destination>>;
async function stage(file:Output,contents:string) {
  await writeFile(file.temp,contents,{flag:'wx',mode:0o600});
  await chmod(file.temp,0o644);
  const stat = await lstat(file.target).catch((error:unknown)=>{
    if (error instanceof Error && 'code' in error && error.code==='ENOENT') return null;
    throw error;
  });
  if (stat) {
    if (!stat.isFile()) inconsistent();
    await link(file.target,file.backup);
    file.saved = true;
  }
}
// Stage both files before publication. Each rename is atomic; roll back on a second rename error.
async function publish(options:Options,html:string,json:string) {
  const a = await destination(options.outHtml);
  const b = await destination(options.outData);
  const files = [a,b];
  const root = await realpath(options.runDir);
  const gate = await realpath(options.qualityPath);
  if (a.target===b.target || files.some(f=>f.target.startsWith(root+sep) || f.target===gate)) inconsistent();
  try {
    await stage(a,html);
    await stage(b,json);
    for (const file of files) {
      await rename(file.temp,file.target);
      file.published = true;
    }
  } catch (error) {
    for (const file of files) {
      if (!file.published) continue;
      if (file.saved) await rename(file.backup,file.target);
      else await rm(file.target);
    }
    throw error;
  } finally {
    for (const file of files) {
      await rm(file.temp,{force:true});
      await rm(file.backup,{force:true});
    }
  }
}
export async function generateReport(options:Options) {
  const data = await loadReportData(options).catch(inconsistent);
  await publish(options,renderMorningReport(data),JSON.stringify(data,null,2)+'\n');
  return data;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  try {
    const [runDir,qualityPath,outHtml,outData] = process.argv.slice(2);
    if (!runDir || !qualityPath || !outHtml || !outData || process.argv.length!==6) inconsistent();
    await generateReport({runDir,qualityPath,outHtml,outData});
  } catch {
    console.error('REPORT_INCONSISTENT: report generation failed');
    process.exitCode = 1;
  }
}
