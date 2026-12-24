/** Packs ../Combined_All_CPR.csv into the drug list asset the app ships with. */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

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
console.log(
  `${drugs.length} drugs, version ${shipped.version}: ${text.length} characters, ${compressed.length} bytes gzipped`,
);

// The prescription page must carry its own font: printed and exported pages cannot load files.
const font = readFileSync(
  join(root, 'node_modules/@fontsource/roboto-condensed/files/roboto-condensed-latin-900-normal.woff2'),
);
writeFileSync(
  join(root, 'src/rx-page/font.generated.ts'),
  `/** Roboto Condensed Black, SIL Open Font License 1.1. */\nexport const CONDENSED_FONT = 'data:font/woff2;base64,${font.toString('base64')}';\n`,
);
