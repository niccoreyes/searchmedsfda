/** Packs data/yakap.tsv, the medicines of the PhilHealth YAKAP GAMOT list, into an asset the app ships with. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import type { GamotPack } from '../src/market/pack.ts';

const root = join(import.meta.dirname, '..');
const lines = readFileSync(join(root, 'data/yakap.tsv'), 'utf8').split('\n').filter(Boolean).map((line) => line.split('\t'));
const printed = lines.filter(([first]) => !first!.startsWith('#'));

const pack: GamotPack = {
  lists: lines
    .filter(([first, id]) => first === '# list' && /^\d/.test(id!))
    .map(([, circular = '', title = '', from = '']) => {
      const rows = printed.filter(([list]) => list === circular);
      rows.forEach((row, at) => {
        if (row.length !== 10 || Number(row[3]) !== at + 1) throw new Error(`Circular ${circular}: row ${at + 1} is damaged.`);
      });
      // Pack sizes make several rows of one preparation.
      const distinct = new Set(rows.filter((row) => row[8]).map((row) => `${row[8]}\t${row[9]}`));
      return { circular, title, from, count: rows.length, rows: [...distinct].map((row) => row.split('\t') as [string, string]) };
    }),
};
const text = JSON.stringify(pack);
const compressed = gzipSync(text, { level: 9 });
const output = join(root, 'assets/data');
mkdirSync(output, { recursive: true });
writeFileSync(join(output, 'yakap.pack'), text);
writeFileSync(join(output, 'yakap.packgz'), compressed);
console.log(`${pack.lists.map(({ circular, count }) => `${count} preparations in ${circular}`).join(', ')}: ${compressed.length} bytes gzipped`);
