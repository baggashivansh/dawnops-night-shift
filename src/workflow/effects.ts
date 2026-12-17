export interface EffectStore { perform<T>(key: string, produce: () => Promise<T>): Promise<T> }
export class FileEffectStore implements EffectStore {
  static open(path: string): Promise<FileEffectStore>;
  static open(): Promise<FileEffectStore> {
    return Promise.reject(new Error('not implemented'));
  }
  perform<T>(key: string, produce: () => Promise<T>): Promise<T>;
  perform(): Promise<never> {
    return Promise.reject(new Error('not implemented'));
  }
}
