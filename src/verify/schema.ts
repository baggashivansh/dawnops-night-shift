import { isHash } from './freeze.ts';

export type Guard = (value: unknown) => boolean;
export function shape(fields: Record<string,Guard>): Guard {
  const keys = Object.keys(fields);
  return value => !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).join('\0') === keys.join('\0') && Object.keys(value).length === keys.length
    && Object.entries(fields).every(([key,guard]) => Object.hasOwn(value,key) && guard(Reflect.get(value,key)));
}
export const nullable = (guard: Guard): Guard => v => v === null || guard(v);
export const list = (guard: Guard): Guard => v => Array.isArray(v) && v.every(guard);
export const one = (...values: unknown[]): Guard => v => values.includes(v);
export const matches = (pattern: RegExp): Guard => v => typeof v === 'string' && pattern.test(v);
export const id = matches(/^[a-z0-9][a-z0-9-]{0,63}$/);
export const code = matches(/^[A-Z][A-Z0-9_]{0,63}$/);
export const relativePath: Guard = v => typeof v === 'string' && /^src\/(?:[\w-]+\/)*[\w.-]+\.ts$/.test(v);
export const bool: Guard = v => typeof v === 'boolean';
export const count: Guard = v => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
export const date: Guard = v => typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
export const binding = {candidateSha:isHash,preTreeSha256:isHash,postTreeSha256:isHash,patchSha256:isHash};
export function invalid(code: string): never { throw Object.assign(new Error(code),{code}); }
