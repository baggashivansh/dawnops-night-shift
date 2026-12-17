import { matches, one, type Guard } from '../verify/schema.ts';

export type Status = 'PASS'|'FAIL'|'UNAVAILABLE';
export const status = one('PASS','FAIL','UNAVAILABLE');
export const text: Guard = v => typeof v === 'string' && v.length <= 300 && !!v.trim() && !/\p{Cc}/u.test(v);
export const commit = matches(/^[a-f\d]{40}$/i);
export const candidate = matches(/^[a-f\d]{64}$/i);
export const revision: Guard = v => commit(v) || candidate(v);
export function decode(json:unknown):unknown {
  if (typeof json !== 'string') return json;
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return undefined;
  }
}
// External harnesses may serialize fields in any order.
export function record(fields:Record<string,Guard>):Guard {
  const entries = Object.entries(fields);
  return v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === entries.length
    && entries.every(([key,guard])=>Object.hasOwn(v,key) && guard(Reflect.get(v,key)));
}
