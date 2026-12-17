import { once } from 'node:events';
import { FileLedger } from '../../../../src/ledger/ledger.ts';
import { append, draft, now } from '../helpers.ts';

const root = process.argv[2];
if (!root) throw new Error('missing root');
const ledger = await FileLedger.open({ root, now });
process.stdout.write('ready\n');
await once(process.stdin, 'data');
process.stdin.pause();
const count = process.argv[3] === 'crash' ? 1000 : 41;
for (let i = 1; i <= count; i++) {
  const type = i === 1 ? 'RUN_CREATED' : i % 2 ? 'RUN_RESUMED' : 'RUN_BLOCKED';
  const result = await append(ledger, draft(type, i));
  process.stdout.write(result.event.eventId + '\n');
}
