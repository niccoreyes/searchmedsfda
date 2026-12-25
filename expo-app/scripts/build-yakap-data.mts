/** Packs data/yakap.tsv, the medicines of the PhilHealth YAKAP GAMOT list, and data/yakap-meaning.tsv into an asset the app ships with. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import type { GamotPack } from '../src/market/pack.ts';

const root = join(import.meta.dirname, '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8').split('\n').filter(Boolean).map((line) => line.split('\t'));
const body = (lines: string[][]) => lines.filter(([first]) => !first!.startsWith('#'));
const lines = read('data/yakap.tsv');
const printed = body(lines);
const meant = body(read('data/yakap-meaning.tsv')).map((line) => {
  const [circular, page, no, generic, strength, form, brand] = line;
  const row = printed.find((row) => row[0] === circular && row[3] === no);
  if (line.length !== 9 || !row?.[8] || row[1] !== page) throw new Error(`No such row in the circular: ${line.join(' | ')}`);
  return { circular, text: [generic, strength, form, ...(brand ? [brand] : [])].join('\n') };
});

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
      return {
        circular, title, from, count: rows.length,
        rows: [...distinct].map((row) => row.split('\t') as [string, string]),
        texts: meant.filter((one) => one.circular === circular).map(({ text }) => text),
      };
    }),
};
const text = JSON.stringify(pack);
const compressed = gzipSync(text, { level: 9 });
const output = join(root, 'assets/data');
mkdirSync(output, { recursive: true });
writeFileSync(join(output, 'yakap.pack'), text);
writeFileSync(join(output, 'yakap.packgz'), compressed);
console.log(`${pack.lists.map(({ circular, count }) => `${count} preparations in ${circular}`).join(', ')}: ${compressed.length} bytes gzipped`);
