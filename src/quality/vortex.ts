import { nullable, one } from '../verify/schema.ts';
import { decode, record, revision, status, text, type Status } from './schema.ts';

export interface VortexSignal {
  schemaVersion:1;
  status:Status;
  reasonCode:string|null;
  detail:string;
  tool:{name:string; version:string}|null;
  analyzedSha:string|null;
}
const schema = record({schemaVersion:one(1),status,reasonCode:nullable(text),detail:v=>v === '' || text(v),
  tool:nullable(record({name:text,version:text})),analyzedSha:nullable(revision)});
export function parseVortexResult(json?:unknown):VortexSignal {
  const value = decode(json);
  if (schema(value)) {
    const result = value as VortexSignal;
    if (result.status !== 'PASS' || (result.tool && result.analyzedSha)) return result;
  }
  return {schemaVersion:1,status:'UNAVAILABLE',reasonCode:json == null?'VORTEX_NOT_RUN':'VORTEX_RESULT_INVALID',
    detail:'',tool:null,analyzedSha:null};
}
