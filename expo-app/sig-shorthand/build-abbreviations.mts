/**
 * Every medical abbreviation in two openly licensed sources, merged by rule. Same input, same output.
 *   node build-abbreviations.mts <folder with LRABR and meta.csv>
 * No meaning is chosen, scored or left out for being unlikely: that is decided later and logged.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const SHA: Record<string, string> = JSON.parse(readFileSync(new URL('./sources.json', import.meta.url), 'utf8')).sha256;
const read = (name: string) => {
  const bytes = readFileSync(`${process.argv[2]}/${name}`);
  const sha = createHash('sha256').update(bytes).digest('hex');
  if (sha !== SHA[name]) throw new Error(`${name} is not the file this was checked with (${sha})`);
  return bytes.toString('utf8');
};
/** Used in: n = notes written by clinicians, m = medical literature, l = the NLM lexicon, p = pathology list. */
const USED: Record<string, string> = { ADAM: 'm', Berman: 'p', Vanderbilt1: 'n', Vanderbilt2: 'n', 'Vanderbilt Discharge Sums': 'n', 'Vanderbilt Clinic Notes': 'n', Stetson: 'n', Columbia: 'n' };

const tidy = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim();
/** Meanings that differ only in capitals, hyphens or a plural are one. */
const sameAs = (long: string) => long.toLowerCase().replace(/[^\p{L}\p{N}+%/<>.]+/gu, ' ').split(' ').map((w) => (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w)).join(' ').trim();

const found = new Map<string, { short: string; long: string; used: Set<string> }>();
const dropped: Record<string, number> = {};
const drop = (why: string) => { dropped[why] = (dropped[why] ?? 0) + 1; };
let rows = 0;
function add(shortRaw: string, longRaw: string, used: string) {
  rows++;
  const short = tidy(shortRaw), long = tidy(longRaw);
  if (!short || !long) return drop('empty');
  if (short.toLowerCase() === long.toLowerCase()) return drop('same as its meaning');
  if (/[\t\n]/.test(short + long)) return drop('unreadable');
  const key = `${short}\t${sameAs(long)}`;
  const old = found.get(key);
  if (!old) found.set(key, { short, long, used: new Set([used]) });
  else {
    drop('repeat');
    old.used.add(used);
    if (long.length < old.long.length || (long.length === old.long.length && long < old.long)) old.long = long;
  }
}

function* csv(text: string): Generator<string[]> {
  const mark = text.split('\n', 1)[0]!.includes('|') ? '|' : ',';
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === mark) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); yield row; row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); yield row; }
}

for (const line of read('LRABR').split('\n')) {
  if (!line) continue;
  const [, short, , , long] = line.split('|');
  add(short ?? '', long ?? '', 'l');
}
const table = csv(read('meta.csv'));
const head = table.next().value as string[];
const at = (name: string) => { const i = head.indexOf(name); if (i < 0) throw new Error(`No column ${name}`); return i; };
const SF = at('SF'), LF = at('LF'), SOURCE = at('Source');
const seenSources: Record<string, number> = {};
for (const row of table) {
  const source = row[SOURCE] ?? '';
  seenSources[source] = (seenSources[source] ?? 0) + 1;
  // Wikipedia is share-alike; the older NLM table is replaced by this year's.
  if (/wikipedia|umls/i.test(source)) { drop(`left out: ${source}`); rows++; continue; }
  const used = USED[source];
  if (!used) throw new Error(`Unknown source ${source}`);
  add(row[SF] ?? '', row[LF] ?? '', used);
}

const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const out = [...found.values()].sort((a, b) => order(a.short.toLowerCase(), b.short.toLowerCase()) || order(a.short, b.short) || order(a.long, b.long));
const text = 'short\tlong\tused\n' + out.map((r) => `${r.short}\t${r.long}\t${[...r.used].sort().join('')}`).join('\n') + '\n';
writeFileSync(new URL('./abbreviations.tsv', import.meta.url), text);
const kept = rows - Object.values(dropped).reduce((a, b) => a + b, 0);
if (kept !== out.length) throw new Error(`Count does not add up: ${kept} and ${out.length}`);
const senses = new Map<string, number>();
for (const r of out) senses.set(r.short.toLowerCase(), (senses.get(r.short.toLowerCase()) ?? 0) + 1);
const report = { rowsRead: rows, dropped, kept: out.length, abbreviations: senses.size, withOneMeaning: [...senses.values()].filter((n) => n === 1).length, seenInClinicalNotes: out.filter((r) => r.used.has('n')).length, megabytes: +(text.length / 1e6).toFixed(1), megabytesGzipped: +(gzipSync(text).length / 1e6).toFixed(1), sha256: createHash('sha256').update(text).digest('hex'), sources: seenSources };
writeFileSync(new URL('./abbreviations.report.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
console.log(report);
