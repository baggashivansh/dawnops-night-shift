export interface FixtureInfo { dir: string; name: string; treeSha256: string; fileCount: number }
export class FixtureError extends Error { declare readonly code: string }
/** Resolve inside trusted real root; reject unsafe segments, links, special entries and limit breaches
 * with a coded FixtureError. Hash sorted length-framed POSIX paths and bytes, never metadata. */
export const inspectFixture: (root: string, name: string) => Promise<FixtureInfo> = () => {
  throw new Error('not implemented');
};
