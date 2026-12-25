/** Packs the tables in ../labs into the lab test asset the app ships with. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import type { LabPack } from '../src/labs/pack.ts';

const root = join(import.meta.dirname, '..');
const read = (name: string) => readFileSync(join(root, 'labs', name), 'utf8').split('\n').filter(Boolean).map((line) => line.split('\t'));
const words = (text: string) => text.split(' ').filter(Boolean);

const loinc = new Map(read('loinc.tsv').map(([code, name]) => [code!, name!]));
const groups: string[] = [];
const tests: LabPack['tests'] = [];
for (const [id = '', ...rest] of read('tests.tsv')) {
  if (id.startsWith('# ')) groups.push(id.slice(2));
  else tests.push(testOf(id, rest));
}
groups.push('More tests');
for (const [id = '', ...rest] of read('directory.tsv')) tests.push(testOf(id, rest));

function testOf(id: string, [name = '', short = '', aliases = '', codes = '', preparation = '', interference = '', guide = '', covers = '']: string[]): LabPack['tests'][number] {
  return [id, name, groups.length - 1, short, aliases, codes, preparation, interference, guide ? 1 : 0, covers];
}

const packages: LabPack['packages'] = [];
let section = '';
for (const line of read('packages.tsv')) {
  if (line[0]!.startsWith('# ')) section = line[0]!.slice(2);
  else packages.push([line[0]!, line[1]!, section, line[2] ?? '', line[3] ?? '', line[4] ?? '']);
}

const ids = new Set(tests.map(([id]) => id));
if (ids.size !== tests.length) throw new Error('Two tests have the same id.');
const unknown = [...tests.flatMap((test) => words(test[9])), ...packages.flatMap((pack) => words(pack.slice(3).join(' ')))].filter((id) => !ids.has(id));
if (unknown.length) throw new Error(`No such test: ${unknown.join(' ')}`);
const codes = new Set(tests.flatMap((test) => words(test[5])));
const uncoded = [...codes].filter((code) => !loinc.has(code));
if (uncoded.length) throw new Error(`Not in loinc.tsv: ${uncoded.join(' ')}. Run scripts/extract-loinc.mts.`);

/**
 * What is asked for most: how many packages of the laboratory include it, which counts double, and its
 * place among all LOINC tests by how often they are requested.
 */
const place = new Map([...loinc.keys()].map((code, at) => [code, at + 1]));
const included = (id: string) => packages.filter((pack) => words(`${pack[3]} ${pack[4]}`).includes(id)).length;
const most = Math.max(...tests.map(([id]) => included(id)));
const asked = ([id, , , , , codes]: LabPack['tests'][number]) =>
  (2 * included(id)) / most + 1 / (1 + Math.min(...words(codes).map((code) => place.get(code)!), Infinity) / 25);
const ranked = tests.filter(([, , group]) => group < groups.length - 1).sort((a, b) => asked(b) - asked(a)).slice(0, 80);
// Potassium is left out when Na, K, Cl is there: one line does for both.
const within = (id: string, other: LabPack['tests'][number]) => id !== other[0] && words(other[9]).includes(id);
const top = ranked
  .filter((test) => !ranked.some((other) => words(test[9] || test[0]).every((id) => within(id, other)) && words(other[9]).length > words(test[9] || test[0]).length))
  .slice(0, 40)
  .map(([id]) => id);

const pack: LabPack = {
  loinc: '2.83',
  read: '2026-12-25',
  groups,
  tests,
  top: top.join(' '),
  packages,
  names: Object.fromEntries([...codes].map((code) => [code, loinc.get(code)!])),
  others: [...loinc].filter(([code]) => !codes.has(code)).map((line) => line.join('\t')).join('\n'),
};
const text = JSON.stringify(pack);
const compressed = gzipSync(text, { level: 9 });
const output = join(root, 'assets/data');
mkdirSync(output, { recursive: true });
writeFileSync(join(output, 'labs.pack'), text);
writeFileSync(join(output, 'labs.packgz'), compressed);
console.log(`${tests.length} lab tests, ${packages.length} packages, ${loinc.size} LOINC codes: ${compressed.length} bytes gzipped`);
