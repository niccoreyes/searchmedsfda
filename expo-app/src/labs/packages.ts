import type { RequestedTest } from '../prescription';
import type { Catalogue, LabPackage, LabTest } from './catalogue';

export interface PackageMatch {
  pack: LabPackage;
  /** Tests of the package that are not asked for yet. */
  missing: LabTest[];
  /** Imaging that comes with it and is not asked for yet. */
  imaging: LabTest[];
  /** Lines the package does not include. */
  beyond: string[];
}

/** What of the package is asked for: the lines of the request that belong to it, and its tests that are still missing. */
export function onRequest<T extends Pick<RequestedTest, 'test'>>({ tests, imaging }: LabPackage, asked: T[], byId: Catalogue['byId']) {
  const all = [...tests, ...imaging];
  const inside = new Set(all.flatMap((test) => test.covers));
  const lines = asked.filter(({ test }) => byId.get(test)?.covers.every((id) => inside.has(id)));
  const have = new Set(asked.flatMap(({ test }) => byId.get(test)?.covers ?? []));
  return { lines, all, missing: all.filter((test) => !test.covers.every((id) => have.has(id))) };
}

/** Fewer lines than this fit too many packages to mean anything. */
const LEAST = 3;

/**
 * The package that holds nearly what is asked for: at most a fifth of it, and one line in five of the
 * request, may differ. Lines without a known test never count towards one.
 */
export function matchPackage({ byId, packages }: Catalogue, asked: Pick<RequestedTest, 'test' | 'name'>[]): PackageMatch | undefined {
  const covers = (tests: LabTest[]) => new Set(tests.flatMap((test) => test.covers));
  const lines = asked.map(({ test, name }) => ({ name, covers: byId.get(test)?.covers ?? [] }));
  const have = new Set(lines.flatMap((line) => line.covers));
  let best: (PackageMatch & { cost: number; size: number }) | undefined;
  for (const pack of packages) {
    const inside = covers([...pack.tests, ...pack.imaging]);
    const within = lines.filter((line) => line.covers.length && line.covers.every((id) => inside.has(id)));
    if (within.length < Math.min(LEAST, pack.tests.length)) continue;
    const lacking = (tests: LabTest[]) => tests.filter((test) => !test.covers.every((id) => have.has(id)));
    const missing = lacking(pack.tests);
    const beyond = lines.filter((line) => !within.includes(line)).map((line) => line.name);
    if (missing.length > pack.tests.length / 5 || beyond.length > lines.length / 5) continue;
    const cost = missing.length + beyond.length;
    if (!best || cost < best.cost || (cost === best.cost && within.length > best.size)) {
      best = { pack, missing, imaging: lacking(pack.imaging), beyond, cost, size: within.length };
    }
  }
  return best && { pack: best.pack, missing: best.missing, imaging: best.imaging, beyond: best.beyond };
}
