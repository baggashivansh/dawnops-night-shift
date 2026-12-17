import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isHash } from './freeze.ts';
import { id, invalid, list, matches, one, shape } from './schema.ts';

interface Manifest {
  schemaVersion: 1;
  checks: {id:string; path:string; sha256:string; version:1; purpose:string}[];
}
const check = shape({id,path:matches(/^src\/investigator\/checks\/[\w-]+\.ts$/),sha256:isHash,
  version:one(1),purpose:matches(/^\S.{0,299}$/)});
const schema = shape({schemaVersion:one(1),checks:list(check)});
const failure = () => invalid('INVALID_TRUSTED_MANIFEST');
function validate(value:unknown) {
  if (!schema(value)) return failure();
  const manifest = value as Manifest;
  const ids = new Set(manifest.checks.map(item=>item.id));
  if (ids.size !== manifest.checks.length || !ids.has('checkout-total-v1') || !ids.has('checkout-suite-v1')) return failure();
  return manifest;
}
export function loadTrustedManifest(path = resolve(import.meta.dirname,'../../src/verify/trusted-checks.json')) {
  return validate(JSON.parse(readFileSync(path,'utf8')));
}
export function pinsFromManifest(manifest:Manifest, repoRoot:string) {
  const {checks} = validate(manifest);
  function pin(checkId:string) {
    const item = checks.find(entry=>entry.id === checkId) ?? failure();
    return {path:resolve(join(repoRoot,item.path)),sha256:item.sha256,checkId};
  }
  return {regression:pin('checkout-total-v1'),suite:pin('checkout-suite-v1')};
}
