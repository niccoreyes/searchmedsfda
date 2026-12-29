/**
 * Makes the public terminology service: the cleaned list and its code in `server/`, which `api/fhir.ts` runs, and the whole
 * lists as files in `public/fhir/files/`. With TERMINOLOGY_OFF set there are no files, as the service is closed.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { build } from 'esbuild';

import cvx from '../terminology/cvx.json' with { type: 'json' };
import { withRxNormRelease } from '../src/terminology/rxnorm-release.ts';

const root = join(import.meta.dirname, '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const rows = (file: string) => {
  const [head, ...lines] = read(file).trimEnd().split('\n').map((line) => line.split('\t'));
  return lines.map((cells) => Object.fromEntries(head!.map((name, i) => [name, cells[i] ?? ''])));
};
const server = join(root, 'server');
mkdirSync(server, { recursive: true });
const bundle = (entry: string, outfile: string) => build({ entryPoints: [join(root, entry)], bundle: true, platform: 'node', format: 'esm', target: 'node22', outfile: join(server, outfile), logLevel: 'warning' });
await Promise.all([bundle('src/terminology/web.ts', 'web.mjs'), bundle('src/terminology/make.ts', 'make.mjs')]);

const { buildTable, drugsFromCsv, REVISION, trusted } = await import(join(server, 'make.mjs'));
const { load } = await import(join(server, 'web.mjs'));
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

const files = join(root, 'public/fhir/files');
rmSync(files, { recursive: true, force: true });
if (process.env.TERMINOLOGY_OFF) {
  console.log('Terminology: closed, so there are no files.');
  process.exit();
}
mkdirSync(files, { recursive: true });
const service = load(packed);
const list = service.downloads.map((id: string) => {
  const whole = JSON.stringify(service.whole(id));
  const name = `${id}-${table.version}.json`;
  const zipped = gzipSync(whole, { level: 9 });
  writeFileSync(join(files, `${name}.gz`), zipped);
  // The host sends the packed file for both addresses and says that it is packed, see vercel.json.
  const about = (file: string, content: string | Buffer) => ({ url: `https://rxbuilder.vercel.app/fhir/files/${file}`, bytes: Buffer.byteLength(content), sha256: createHash('sha256').update(content).digest('hex') });
  return { id, resourceType: id.includes('-to-') ? 'ConceptMap' : 'CodeSystem', json: about(name, whole), gzip: about(`${name}.gz`, zipped) };
});
const { version: cvxVersion, source: cvxSource, sha256: cvxHash } = cvx;
const { version: rxnormVersion, source: rxnormSource, sha256: rxnormHash } = release;
writeFileSync(join(files, 'latest.json'), `${JSON.stringify({
  version: table.version,
  date: table.date,
  rxnorm: table.rxnorm,
  sources: {
    rxnorm: { version: rxnormVersion, url: rxnormSource, sha256: rxnormHash },
    cvx: { version: cvxVersion, url: cvxSource, sha256: cvxHash },
  },
  files: list,
}, null, 2)}\n`);
console.log(`Terminology ${table.version}: ${table.count} products, ${table.generics.length} generics, ${packed.length} bytes for the service, files ${list.map((one: { json: { bytes: number } }) => `${(one.json.bytes / 1e6).toFixed(1)} MB`).join(', ')}`);
