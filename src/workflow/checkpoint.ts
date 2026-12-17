export class CheckpointStore {
  static open(dir: string): Promise<CheckpointStore>;
  static open(): Promise<CheckpointStore> {
    return Promise.reject(new Error('not implemented'));
  }
  save(runId: string, checkpoint: unknown): Promise<void>;
  save(): Promise<void> {
    return Promise.reject(new Error('not implemented'));
  }
  load(runId: string): Promise<unknown>;
  load(): Promise<unknown> {
    return Promise.reject(new Error('not implemented'));
  }
  remove(runId: string): Promise<void>;
  remove(): Promise<void> {
    return Promise.reject(new Error('not implemented'));
  }
}
