/**
 * Packs `sig-shorthand/` for the app:
 * - `src/sig/shorthand.generated.ts`: our own prescription shorthand, part of the app itself.
 * - `assets/data/abbreviations.pack` and `.packgz`: the long list to look up meanings, loaded when needed.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const root = join(import.meta.dirname, '..');
const source = join(root, 'sig-shorthand');

const read = (file: string) => readFileSync(join(source, file), 'utf8').trimEnd().split('\n').slice(1).map((line) => line.split('\t'));

/** What can be written, each as `kind:words`. */
const entries = new Map<string, string[]>();
const status = new Map<string, string>();
for (const [state, kind, shorthand, writes] of read('shorthand.tsv') as [string, string, string, string][]) {
  status.set(shorthand, state);
  if (state === 'ready') entries.set(shorthand, [`${kind}:${writes}`]);
}
// Several meanings: the sentence and the medicine decide, see `src/sig/senses.ts`.
const several = new Map<string, string[]>();
for (const [shorthand, kind, writes] of read('senses.tsv') as [string, string, string][]) several.set(shorthand, [...(several.get(shorthand) ?? []), `${kind}:${writes}`]);
for (const [shorthand, meanings] of several) entries.set(shorthand, meanings);
for (const [shorthand, state] of status) if (state === 'ask' && !entries.has(shorthand) && !several.has(shorthand.replace(/\./g, ''))) throw new Error(`${shorthand} has no meanings in senses.tsv.`);
for (const [shorthand, state] of status) if ((state === 'review' || state === 'never') && several.has(shorthand.replace(/\./g, ''))) throw new Error(`${shorthand} is marked ${state}, but senses.tsv would write it.`);
/** Known, but nothing is written until a clinician has confirmed the meaning. */
const waiting = [...status].filter(([, state]) => state === 'review').map(([shorthand]) => shorthand);

/** What fits which form: `y` yes, `n` no, `?` not settled. The own list comes before the asked answers. */
const forms = Object.keys(JSON.parse(readFileSync(join(source, 'forms.json'), 'utf8')) as Record<string, string>);
const table = new Map<string, string[]>();
for (const [subject, form, , answer] of read('context-answers.tsv') as [string, string, string, string][]) {
  const at = forms.indexOf(form);
  if (at < 0 || answer === 'failed') continue;
  if (!table.has(subject)) table.set(subject, forms.map(() => '?'));
  table.get(subject)![at] = Number(answer) >= 0.7 ? 'y' : Number(answer) <= 0.3 ? 'n' : '?';
}
for (const [subject, yes, open] of read('fits.tsv') as [string, string, string | undefined][]) {
  const list = (text = '') => text.split(',').filter(Boolean).map((form) => (forms.includes(form) ? form : (() => { throw new Error(`No form ${form}`); })()));
  const [sure, unsure] = [list(yes), list(open)];
  table.set(subject, forms.map((form) => (sure.includes(form) ? 'y' : unsure.includes(form) ? '?' : 'n')));
}

writeFileSync(
  join(root, 'src/sig/shorthand.generated.ts'),
  `// Made by scripts/build-shorthand-data.mts from sig-shorthand/. Do not edit.
/** Shorthand, then each meaning after its kind. */
export const SHORTHAND = ${JSON.stringify([...entries].map((entry) => entry.flat().join('\t')).join('\n'))};
/** Shorthand that stays as typed until a clinician has confirmed what it means. */
export const WAITING = ${JSON.stringify(waiting.join('\n'))};
export const FORMS = ${JSON.stringify(forms)} as const;
/** For each meaning, one sign per form: y fits, n does not, ? is not settled. */
export const FITS = ${JSON.stringify([...table].map(([subject, signs]) => `${subject}\t${signs.join('')}`).join('\n'))};
`,
);

const ranked = gunzipSync(readFileSync(join(source, 'ranked.tsv.gz'))).toString().trimEnd().split('\n').slice(1).map((line) => line.split('\t') as [string, string, string, string]);
/** How many meanings use a word. Shorthand that is a word, such as "pain", is only looked up when typed in capitals. */
const words = new Map<string, number>();
for (const [, long] of ranked) for (const word of new Set(long.toLowerCase().match(/[a-z]{3,}/g))) words.set(word, (words.get(word) ?? 0) + 1);
/** Capitals and a plural make no other meaning. */
const once = (meanings: string[]) => [...new Map(meanings.toReversed().map((meaning) => [meaning.slice(2).toLowerCase().replace(/s$/, ''), meaning])).values()].reverse();
const lines = new Map<string, string[]>();
for (const [short, long, place, about] of ranked) {
  const key = short.toLowerCase();
  if (!lines.has(key)) lines.set(key, []);
  lines.get(key)!.push(`${place}${about}${long}`);
}
// Sorted by place, so that the app only cuts the line.
const text = `\n${[...lines].map(([key, meanings]) => [key, (words.get(key) ?? 0) > 3 ? 'word' : '', ...once(meanings.sort((a, b) => a.charCodeAt(0) - b.charCodeAt(0)))].join('\t')).join('\n')}\n`;
const compressed = gzipSync(text, { level: 9 });
const output = join(root, 'assets/data');
mkdirSync(output, { recursive: true });
writeFileSync(join(output, 'abbreviations.pack'), text);
writeFileSync(join(output, 'abbreviations.packgz'), compressed);
console.log(`${entries.size} shorthand entries, ${table.size} meanings by form, ${lines.size} abbreviations: ${compressed.length} bytes gzipped`);
