/** Makes the public terminology service: the cleaned list and its code in `server/`, which `api/fhir.ts` runs. */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { build } from 'esbuild';

import { withRxNormRelease } from '../src/terminology/rxnorm-release.ts';

const root = join(import.meta.dirname, '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const rows = (file: string) => {
  const [head, ...lines] = read(file).trimEnd().split('\n').map((line) => line.split('\t'));
  return lines.map((cells) => Object.fromEntries(head!.map((name, i) => [name, cells[i] ?? ''])));
};
const server = join(root, 'server');
mkdirSync(server, { recursive: true });
// Earlier builds left whole lists here, which would still be published.
rmSync(join(root, 'public/fhir/files'), { recursive: true, force: true });
const bundle = (entry: string, outfile: string) => build({ entryPoints: [join(root, entry)], bundle: true, platform: 'node', format: 'esm', target: 'node22', outfile: join(server, outfile), logLevel: 'warning' });
await Promise.all([bundle('src/terminology/web.ts', 'web.mjs'), bundle('src/terminology/make.ts', 'make.mjs')]);

const { buildTable, drugsFromCsv, REVISION, trusted } = await import(join(server, 'make.mjs'));
const { version: listVersion } = JSON.parse(read('src/drugs/shipped.json'));
const release = JSON.parse(read('terminology/rxnorm-release.json'));
const cached = JSON.parse(read('terminology/rxnorm.json'));
const reviewed = rows('terminology/rxnorm-by-hand.tsv');
const table = buildTable({
  listVersion,
  drugs: drugsFromCsv(read('../Combined_All_CPR.csv')),
  corrections: rows('terminology/corrections.tsv'),
  rxnorm: trusted(withRxNormRelease(release, cached), reviewed),
  forNameRepairs: trusted(cached, reviewed),
  shorthand: rows('terminology/shorthand.tsv'),
  same: rows('terminology/same-generic.tsv'),
  retired: rows('terminology/retired.tsv'),
  retiredGenerics: rows('terminology/retired-generics.tsv'),
});
const text = JSON.stringify(table);
// The same version always has the same content. What was published under it is known by this.
const sha256 = createHash('sha256').update(text).digest('hex');
const known = JSON.parse(read('terminology/published.json')) as { version: string; sha256: string };
if (known.version === table.version && known.sha256 !== sha256) {
  throw new Error(`The data changed and its version ${table.version} did not. Raise REVISION (now ${REVISION}) in src/terminology/build.ts, and put version and hash in terminology/published.json: ${sha256}`);
}
if (known.version !== table.version) throw new Error(`Put this in terminology/published.json: ${JSON.stringify({ version: table.version, sha256 })}`);
const packed = gzipSync(text, { level: 9 });
writeFileSync(join(server, 'terminology.json.gz'), packed);

console.log(`Terminology ${table.version}: ${table.count} products, ${table.generics.length} generics, ${packed.length} bytes for the service`);
