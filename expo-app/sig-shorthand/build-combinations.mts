/**
 * Every way the listed parts of a dosing direction can be joined, made by rule. No list was typed by hand
 * except the parts below. The app should use the rules, and the file only to test that it reads all of them.
 *   node build-combinations.mts
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const out = new Map<string, Set<string>>();
const put = (short: string, writes: string) => { const s = short.toLowerCase(); (out.get(s) ?? out.set(s, new Set()).get(s)!).add(writes); };
const n = (count: number, one: string) => (count === 1 ? one : `${count} ${one}s`);

// 1. Every N hours, days, weeks, months, minutes, and ranges of them.
const UNITS: [string, string[], number[]][] = [
  ['minute', ['min', 'mins'], [5, 10, 15, 20, 30, 45]],
  ['hour', ['h', 'hr', 'hrs', 'hourly', '°'], [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 18, 24, 36, 48, 72]],
  ['day', ['d', 'day', 'days'], [1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 28, 30]],
  ['week', ['w', 'wk', 'wks', 'week', 'weeks'], [1, 2, 3, 4, 6, 8, 10, 12]],
  ['month', ['mo', 'mos', 'mth', 'month', 'months'], [1, 2, 3, 4, 6, 12]],
];
for (const [unit, spellings, counts] of UNITS) for (const spelling of spellings) {
  for (const count of counts) for (const short of [`q${count}${spelling}`, `q ${count}${spelling}`, `q${count} ${spelling}`, `q ${count} ${spelling}`, `every ${count}${spelling}`, `every ${count} ${spelling}`]) put(short, `every ${n(count, unit)}`);
  for (const a of counts) for (const b of counts) if (a < b && b <= 2 * a) for (const dash of ['-', '–', ' to ', '-to-']) for (const q of ['q', 'q ']) put(`${q}${a}${dash}${b}${spelling}`, `every ${a} to ${b} ${unit}s`);
}

// 2. N times a day, week or month.
const TIMES = ['', 'once', 'twice', 'three times', 'four times', 'five times', 'six times'];
for (let count = 1; count <= 6; count++) for (const [per, spellings] of [['day', ['d', 'day']], ['week', ['w', 'wk', 'week']], ['month', ['mo', 'month']]] as const) for (const spelling of spellings) for (const x of ['x', ' x', '×']) for (const join of ['/', ' / ', ' a ', ' per ']) put(`${count}${x}${join}${spelling}`, `${TIMES[count]} a ${per}`);

// 3. Frequency joined with meals, bedtime and "as needed".
const OFTEN: Record<string, string> = { od: 'once a day', qd: 'once a day', bid: 'twice a day', bd: 'twice a day', tid: 'three times a day', tds: 'three times a day', qid: 'four times a day', qds: 'four times a day' };
const WHEN: Record<string, string> = { ac: 'before meals', pc: 'after meals', achs: 'before meals and at bedtime', pchs: 'after meals and at bedtime', prn: 'as needed' };
const ONCE: Record<string, string> = { hs: 'at bedtime', am: 'in the morning', pm: 'in the evening' };
const JOIN = ['', ' ', '-', '/', ', '];
for (const [often, oftenWrites] of Object.entries(OFTEN)) for (const join of JOIN) {
  for (const [when, whenWrites] of Object.entries({ ...WHEN, ...(oftenWrites === 'once a day' ? ONCE : {}) })) {
    put(`${often}${join}${when}`, `${oftenWrites} ${whenWrites}`);
    if (when !== 'prn') put(`${often}${join}${when} prn`, `${oftenWrites} ${whenWrites} as needed`);
  }
}
for (const count of [4, 6, 8, 12, 24]) for (const join of JOIN) put(`q${count}h${join}prn`, `every ${count} hours as needed`);

// 4. For how long.
for (let count = 1; count <= 31; count++) for (const [unit, spellings, most] of [['day', ['d', 'day', 'days', '/7'], 31], ['week', ['w', 'wk', 'wks', 'week', 'weeks', '/52'], 12], ['month', ['mo', 'mos', 'month', 'months', '/12'], 12]] as const) if (count <= most) for (const spelling of spellings) for (const lead of ['x', 'x ', '× ', '×', 'for ']) for (const gap of spelling.startsWith('/') ? [''] : ['', ' ']) put(`${lead}${count}${gap}${spelling}`, `for ${n(count, unit).replace(/^(day|week|month)$/, '1 $1')}`);

const rows = [...out].map(([short, writes]) => [short, [...writes].sort()] as const).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
const known = new Map<string, string[]>();
for (const line of readFileSync(new URL('./abbreviations.tsv', import.meta.url), 'utf8').split('\n').slice(1)) { const [s, l] = line.split('\t'); if (s) (known.get(s.toLowerCase()) ?? known.set(s.toLowerCase(), []).get(s.toLowerCase())!).push(l!); }
const twoMeanings = rows.filter(([, writes]) => writes.length > 1);
const text = 'shorthand\twrites\talso\n' + rows.map(([s, w]) => `${s}\t${w.join(' | ')}\t${(known.get(s) ?? []).slice(0, 3).join(' | ')}`).join('\n') + '\n';
writeFileSync(new URL('./combinations.tsv', import.meta.url), text);
console.log({ combinations: rows.length, directions: new Set(rows.flatMap(([, w]) => w)).size, twoMeanings, alsoAnAbbreviation: rows.filter(([s]) => known.has(s)).map(([s, w]) => `${s}: ${w[0]} / ${known.get(s)!.slice(0, 2).join(', ')}`), sha256: createHash('sha256').update(text).digest('hex').slice(0, 16) });
