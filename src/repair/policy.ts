import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute } from 'node:path';
import { isUtf8 } from 'node:buffer';
import { inspectFixture } from '../investigator/fixture.ts';
import { byteOrder, type TreeEntry, type TreeSnapshot } from './snapshot.ts';

export interface PatchPolicy {
  allowedPrefixes: readonly string[]; allowedExtensions: readonly string[];
  maxFilesChanged: number; maxChangedLines: number; maxFileBytes: number;
}
export const defaultPolicy: PatchPolicy = {
  allowedPrefixes: ['src/'], allowedExtensions: ['.ts'], maxFilesChanged: 2, maxChangedLines: 12, maxFileBytes: 32768,
};
export interface Violation { code: string; path: string }
export interface Change {
  path: string; op: 'modified'; beforeSha256: string; afterSha256: string; addedLines: number; removedLines: number;
}
export interface PolicyDecision { accepted: boolean; violations: Violation[]; changes: Change[]; diff: string }
export interface ProtectedAsset { path: string; kind: 'tree' | 'file'; sha256: string; root?: string }

function unique(items: Violation[]) {
  const sorted = items.sort((a,b) => byteOrder(a.code,b.code) || byteOrder(a.path,b.path));
  return sorted.filter((v,i) => v.code !== sorted[i-1]?.code || v.path !== sorted[i-1]?.path).slice(0,50);
}
function denied(path: string) {
  const parts = path.toLowerCase().split('/');
  return parts.some(p => /^\.(?:git|env|ssh|npmrc|tirion|omega|cursor)/.test(p)
    || /^(?:node_modules|package(?:-lock)?\.json|tests?|__tests__|checks|evidence|hooks|credentials|fixtures)$/.test(p))
    || /\.(?:test|spec|check)\./i.test(basename(path));
}
function lines(content: Buffer) {
  const value = content.toString();
  const result: string[] = [];
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] !== '\n') continue;
    result.push(value.slice(start, i + 1));
    start = i + 1;
  }
  if (start < value.length) result.push(value.slice(start));
  return result;
}
function hunk(path: string, before: Buffer, after: Buffer) {
  const a = lines(before), b = lines(after);
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  while (a.length > start && b.length > start && a.at(-1) === b.at(-1)) { a.pop(); b.pop(); }
  const removedLines = a.length - start, addedLines = b.length - start;
  const render = (list: readonly string[], mark: string) => list.slice(start).map(s => mark+s+(s.endsWith('\n') ? '' : '\n\\ No newline at end of file\n')).join('');
  const range = (n: number) => String(start + Number(n > 0)) + ',' + String(n);
  const diff = `--- a/${path}\n+++ b/${path}\n@@ -${range(removedLines)} +${range(addedLines)} @@\n` + render(a,'-') + render(b,'+');
  return { addedLines, removedLines, diff };
}
function text(entry: TreeEntry) {
  return entry.content && isUtf8(entry.content) && !entry.content.includes(0) ? entry.content : null;
}
export function evaluatePatch(baseline: TreeSnapshot, after: TreeSnapshot, policy = defaultPolicy): PolicyDecision {
  const violations: Violation[] = [], changes: Change[] = [];
  const index = (tree: TreeSnapshot) => new Map(tree.entries.map(e => [e.path,e]));
  const old = index(baseline), current = index(after);
  let files = 0, total = 0, diff = '';
  if (baseline.truncated || after.truncated) violations.push({ code:'SNAPSHOT_LIMIT',path:'' });
  for (const path of [...new Set([...old.keys(),...current.keys()])].sort(byteOrder)) {
    const a = old.get(path), b = current.get(path);
    const reject = (code: string) => violations.push({code,path});
    for (const e of [a,b]) {
      if (e?.kind === 'symlink') reject('SYMLINK');
      if (e?.kind === 'other') reject('SPECIAL_FILE');
    }
    if (a && a.kind === b?.kind && a.mode === b.mode && (a.kind === 'dir' ||
      (a.sha256 === b.sha256 && a.size === b.size && a.content?.equals(b.content ?? Buffer.alloc(0)) !== false))) continue;
    if (denied(path)) reject('PATH_DENIED');
    if (a && b && a.mode !== b.mode) reject('MODE_CHANGED');
    if (a && a.kind !== b?.kind) reject('FILE_DELETED');
    if (b && b.kind !== a?.kind) reject(b.kind === 'dir' ? 'DIRECTORY_ADDED' : 'FILE_ADDED');
    if (a?.kind === 'file' || b?.kind === 'file') files++;
    if (b?.kind !== 'file') continue;
    const allowed = policy.allowedPrefixes.some(p => path.startsWith(p));
    const typed = policy.allowedExtensions.includes(extname(path));
    if (!allowed) reject('PATH_NOT_ALLOWED');
    if (!typed) reject('TYPE_NOT_ALLOWED');
    if (b.mode & 0o111) reject('EXECUTABLE_BIT');
    if (b.size > policy.maxFileBytes || (a && a.size > policy.maxFileBytes)) reject('FILE_TOO_LARGE');
    const next = text(b), prev = a && text(a);
    if (!next || (a?.kind === 'file' && !prev)) reject('BINARY_CONTENT');
    if (!prev || !next || !a.sha256 || !b.sha256 || prev.equals(next)) continue;
    const h = hunk(path,prev,next);
    total += h.addedLines + h.removedLines;
    if (!allowed || !typed || denied(path)) continue;
    changes.push({path,op:'modified',beforeSha256:a.sha256,afterSha256:b.sha256,addedLines:h.addedLines,removedLines:h.removedLines});
    if (diff.length < 16384) diff += h.diff;
  }
  if (files > policy.maxFilesChanged) violations.push({code:'TOO_MANY_FILES',path:''});
  if (total > policy.maxChangedLines) violations.push({code:'PATCH_TOO_LARGE',path:''});
  if (!changes.length && !violations.length) violations.push({code:'EMPTY_PATCH',path:''});
  const bytes = Buffer.from(diff).subarray(0,16384);
  return { accepted: !violations.length && changes.length > 0, violations:unique(violations), changes,
    diff:new TextDecoder().decode(bytes,{stream:true}) };
}

async function assetDigest({path,kind,root}: ProtectedAsset) {
  if (kind === 'tree') {
    const fixture = isAbsolute(path) ? await inspectFixture(dirname(path),basename(path)) : await inspectFixture(root ?? '.',path);
    return fixture.treeSha256;
  }
  if (!(await lstat(path)).isFile()) throw new Error('INVALID_ASSET');
  return createHash('sha256').update(await readFile(path)).digest('hex');
}
export async function verifyProtectedAssets(assets: readonly ProtectedAsset[]): Promise<Violation[]> {
  const violations: Violation[] = [];
  for (const asset of assets) {
    if (await assetDigest(asset).catch(() => null) !== asset.sha256) violations.push({code:'PROTECTED_ASSET_MODIFIED',path:asset.path});
  }
  return unique(violations);
}
