/**
 * Makes labs/loinc.tsv from the LOINC release (the zip from loinc.org, which is not in the repository):
 * node scripts/extract-loinc.mts <Loinc_2.83.zip>
 * Codes and official names are copied unchanged. See labs/README.md for what is taken.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseCsv } from '../src/drugs/csv.ts';

const labs = join(import.meta.dirname, '../labs');
const [zip] = process.argv.slice(2);
if (!zip) throw new Error('Name the LOINC zip file.');
const csv = execFileSync('unzip', ['-p', zip, 'LoincTable/Loinc.csv'], { maxBuffer: 2 ** 30, encoding: 'utf8' });
const [head, ...rows] = parseCsv(csv);
const at = (name: string) => {
  const index = head!.indexOf(name);
  if (index < 0) throw new Error(`Loinc.csv has no column ${name}`);
  return index;
};
const [code, name, status, order, rank, kind, notice, reason] = [
  'LOINC_NUM', 'LONG_COMMON_NAME', 'STATUS', 'ORDER_OBS', 'COMMON_TEST_RANK', 'CLASSTYPE', 'EXTERNAL_COPYRIGHT_NOTICE', 'STATUS_TEXT',
].map(at) as [number, number, number, number, number, number, number, number];

const isOrder = (row: string[]) => row[order] === 'Order' || row[order] === 'Both';

const used = new Set(
  ['tests.tsv', 'directory.tsv'].flatMap((file) => readFileSync(join(labs, file), 'utf8').split('\n').flatMap((line) => (line.startsWith('#') ? [] : (line.split('\t')[4] ?? '').split(' ').filter(Boolean)))),
);
const named = rows.filter((row) => used.has(row[code]!));
const missing = [...used].filter((one) => !named.some((row) => row[code] === one));
if (missing.length) throw new Error(`Not in this release: ${missing.join(' ')}`);
// Another code is only named, never put in its place: which one fits depends on what the laboratory does.
const stale = named.filter((row) => row[status] !== 'ACTIVE');
if (stale.length) {
  const instead = parseCsv(execFileSync('unzip', ['-p', zip, 'LoincTable/MapTo.csv'], { maxBuffer: 2 ** 28, encoding: 'utf8' }));
  const said = stale.map((row) => {
    const others = instead.filter(([from]) => from === row[code]).map(([, to]) => to);
    return `${row[code]} is ${row[status]}. ${row[reason]} LOINC lists instead: ${others.join(', ') || 'nothing'}.`;
  });
  throw new Error(`${said.join('\n')}\nUse another code only if it surely fits. Otherwise leave the test without one.`);
}
// One that LOINC means for results only does not say what is asked for.
const notOrders = named.filter((row) => !isOrder(row));
if (notOrders.length) {
  const said = notOrders.map((row) => `${row[code]} ${row[name]} (${row[order] || 'not said'})`);
  throw new Error(`Not meant for orders by LOINC:\n${said.join('\n')}\nUse a code for ordering it only if it surely fits. Otherwise leave the test without one.`);
}
// A code owned by somebody else needs that owner's notice beside it.
const owned = named.filter((row) => row[notice]);
if (owned.length) throw new Error(`Has a copyright notice of its own: ${owned.map((row) => row[code]).join(' ')}`);

const common = rows
  .filter((row) => row[status] === 'ACTIVE' && isOrder(row) && Number(row[rank]) > 0 && /^[12]$/.test(row[kind]!) && !row[notice])
  .sort((a, b) => Number(a[rank]) - Number(b[rank]));
const lines = [...common, ...named.filter((row) => !common.includes(row))].map((row) => `${row[code]}\t${row[name]}`);
writeFileSync(join(labs, 'loinc.tsv'), `${lines.join('\n')}\n`);
console.log(`${lines.length} LOINC codes, ${named.length} of them used by the tests`);
