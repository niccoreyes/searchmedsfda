/** Packs ../Combined_All_CPR.csv into the drug list asset the app ships with, and the page script for phones. */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { build } from 'esbuild';

import { drugsFromCsv } from '../src/drugs/csv.ts';
import { encodePack } from '../src/drugs/pack.ts';

const root = join(import.meta.dirname, '..');
const shipped = JSON.parse(readFileSync(join(root, 'src/drugs/shipped.json'), 'utf8'));
const csv = readFileSync(join(root, '../Combined_All_CPR.csv'));
const hash = createHash('sha256').update(csv).digest('hex');
if (hash !== shipped.sourceSha256) {
  throw new Error(
    `Combined_All_CPR.csv changed. Put its CodeSystem version and this hash in src/drugs/shipped.json: ${hash}`,
  );
}

const drugs = drugsFromCsv(csv.toString('utf8'));
const text = encodePack(shipped.version, drugs);
const compressed = gzipSync(text, { level: 9 });
const output = join(root, 'assets/data');
mkdirSync(output, { recursive: true });
// Phones read the plain text; app packages compress it themselves.
writeFileSync(join(output, 'drugs.pack'), text);
writeFileSync(join(output, 'drugs.packgz'), compressed);
// The website offers the same list to apps that came with an older one, see src/drugs/refresh.ts. The host sends it unpacked by name, see vercel.json.
const offered = join(root, 'public/drugs');
rmSync(offered, { recursive: true, force: true });
mkdirSync(offered, { recursive: true });
writeFileSync(join(offered, `${shipped.version}.pack.gz`), compressed);
writeFileSync(join(offered, 'latest.json'), `${JSON.stringify({ version: shipped.version, count: drugs.length })}\n`);
console.log(
  `${drugs.length} drugs, version ${shipped.version}: ${text.length} characters, ${compressed.length} bytes gzipped`,
);

// The part of the prescription page that runs inside the web view on phones, as one piece of text.
const packed = await build({
  entryPoints: [join(root, 'src/rx-page/phone.ts')],
  bundle: true,
  minify: true,
  write: false,
  target: ['chrome97', 'safari15.4'],
});
// "</script" would end the script it is placed in.
const script = packed.outputFiles[0]!.text.replaceAll('</script', '<\\/script');
writeFileSync(join(root, 'src/rx-page/phone.generated.ts'), `export const PHONE_SCRIPT = ${JSON.stringify(script)};\n`);
console.log(`Page script for phones: ${script.length} characters`);
