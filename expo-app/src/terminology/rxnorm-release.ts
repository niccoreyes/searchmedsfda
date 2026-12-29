import type { RxNorm } from './clean';

/** Supplement the bulk release with prior name matches. Across releases, keep an alias only if its target still exists unchanged. */
export function withRxNormRelease(release: RxNorm, cached: RxNorm): RxNorm {
  const sameRelease = release.version === cached.version;
  const names = { ...release.names };
  for (const [name, match] of Object.entries(cached.names)) {
    if (!match || Object.hasOwn(names, name)) continue;
    const id = match.slice(1);
    const unchanged = release.concepts[id] && release.concepts[id] === cached.concepts[id] &&
      JSON.stringify(release.combinations[id]) === JSON.stringify(cached.combinations[id]);
    if (sameRelease || unchanged) names[name] = match;
  }
  return {
    version: release.version,
    concepts: sameRelease ? { ...cached.concepts, ...release.concepts } : release.concepts,
    combinations: sameRelease ? { ...cached.combinations, ...release.combinations } : release.combinations,
    names,
  };
}
