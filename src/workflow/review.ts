import type { AppendResult, FileLedger } from '../ledger/ledger.ts';
import type { Verified } from '../run/events.ts';

type Review = Verified & { actor: string };
type HumanAction<T> = (ledger: FileLedger, runId: string, op: T) => Promise<AppendResult>;
const unavailable = () => Promise.reject(new Error('not implemented'));
export const approve: HumanAction<Review> = unavailable;
export const reject: HumanAction<Review & { reasonCode: string }> = unavailable;
export const cancel: HumanAction<{ actor: string; reasonCode: string }> = unavailable;
export const resumeBlocked: HumanAction<{ actor: string }> = unavailable;
