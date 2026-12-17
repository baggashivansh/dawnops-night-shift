import { setTimeout as delay } from 'node:timers/promises';
import { runDemo, type DemoOptions } from '../demo/pipeline.ts';

export function parseTimeOfDay(text: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) throw new Error('INVALID_TIME');
  return { hours: Number(text.slice(0,2)), minutes: Number(text.slice(3)) };
}

export function nextOccurrence(now: Date, at: string): Date {
  const { hours, minutes } = parseTimeOfDay(at);
  const occurrence = (day: number) => new Date(now.getFullYear(),now.getMonth(),day,hours,minutes,0,0);
  const today = occurrence(now.getDate());
  return today > now ? today : occurrence(now.getDate() + 1);
}

interface Clock {
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
  pollMs?: number;
}
export async function waitUntil(target: Date, options: Clock = {}) {
  const { now = () => new Date(), signal, pollMs = 15000 } = options;
  if (!Number.isFinite(pollMs) || pollMs <= 0 || !Number.isFinite(target.getTime())) throw new Error('INVALID_TIME');
  while (!signal?.aborted) {
    const remaining = target.getTime() - now().getTime();
    if (remaining <= 0) return;
    const ms = Math.min(pollMs,remaining);
    try {
      if (options.sleep) await options.sleep(ms);
      else await delay(ms,undefined,{ signal });
    } catch (error) {
      if (!signal?.aborted) throw error;
    }
  }
  throw new Error('SCHEDULE_ABORTED');
}

function localIso(date: Date) {
  const offset = -date.getTimezoneOffset();
  const pad = (n: number) => String(n).padStart(2,'0');
  const local = new Date(date.getTime() + offset * 60000).toISOString().slice(0,19);
  return local + (offset < 0 ? '-' : '+') + pad(Math.floor(Math.abs(offset) / 60)) + ':' + pad(Math.abs(offset) % 60);
}

export interface ScheduleOptions extends DemoOptions {
  at: string;
  dryRun?: boolean;
  deps?: Clock & { runDemo?: typeof runDemo };
}
export async function runScheduled({ at, dryRun, deps = {}, ...options }: ScheduleOptions) {
  const now = deps.now ?? options.now ?? (() => new Date());
  const target = nextOccurrence(now(),at);
  options.log?.(`DawnOps scheduled run at ${localIso(target)} (mode ${options.mode}). The host machine must stay powered on and awake.`);
  if (dryRun) return undefined;
  await waitUntil(target,{ ...deps, now });
  return (deps.runDemo ?? runDemo)({ ...options, now });
}
