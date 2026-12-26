/**
 * Puts the meanings of every abbreviation in order, by fixed rules from the kept answers.
 *   node rank-abbreviations.mts        writes ranked.tsv.gz, the same file every time
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const read = (file: string) => (existsSync(join(import.meta.dirname, file)) ? readFileSync(join(import.meta.dirname, file), 'utf8') : gunzipSync(readFileSync(join(import.meta.dirname, `${file}.gz`))).toString());
const answers = new Map<string, string>();
/** Who answered, and when. */
const sources = new Map<string, string>();
for (const line of read('answers.tsv').split('\n').slice(1)) {
  const [question, short, long, control, answer, by, day] = line.split('\t') as [string, string, string, string, string, string, string];
  if (!answer || control || answer === 'failed') continue;
  answers.set(`${question}\t${short}\t${long}`, answer);
  sources.set(`${question}\t${short}\t${long}`, `${by}\t${day}`);
}
const number = (question: string, short: string, long: string) => {
  const answer = answers.get(`${question}\t${short}\t${long}`);
  if (answer === undefined) throw new Error(`No answer: ${question} ${short} ${long}`);
  return Number(answer);
};
/** The model and day of the latest of the answers that a row rests on. */
const sourceOf = (short: string, long: string) =>
  [`usual\t${short}\t${long}`, `clinical\t\t${long}`, `reason\t\t${long}`, `kind\t\t${long}`].map((key) => sources.get(key)!).sort((a, b) => a.split('\t')[1]!.localeCompare(b.split('\t')[1]!)).at(-1)!;
const out = read('abbreviations.tsv').trimEnd().split('\n').slice(1).map((line) => {
  const [short, long, used] = line.split('\t') as [string, string, string];
  const [usual, clinical, reason] = [number('usual', short, long), number('clinical', '', long), number('reason', '', long)];
  const kind = answers.get(`kind\t\t${long}`)!.split(' ')[0]!;
  const notes = used.includes('n');
  // Hidden meanings can still be opened, after all others.
  const rule = usual < 0.3 ? 'usual below 0.3' : clinical < 0.3 ? 'clinical below 0.3' : `5 x usual + 2 x clinical${notes ? ' + 2, seen in clinicians’ notes' : ''}`;
  const place = usual < 0.3 || clinical < 0.3 ? 9 : 8 - Math.min(8, Math.floor((5 * usual + 2 * clinical + (notes ? 2 : 0)) * (8 / 9)));
  const about = reason >= 0.5 ? 'r' : kind === 'medicine' ? 'm' : 'o';
  return [short, long, place, about, usual, clinical, reason, kind, rule, place === 9 ? 'under More' : `place ${place + 1}`, sourceOf(short, long)].join('\t');
});
const packed = gzipSync(`abbreviation\tmeaning\tplace\tabout\tusual\tclinical\treason\tkind\trule\toutcome\tmodel\tdate\n${out.join('\n')}\n`, { level: 9 });
writeFileSync(join(import.meta.dirname, 'ranked.tsv.gz'), packed);
console.log(out.length, 'meanings,', out.filter((line) => !line.includes('\tunder More\t')).length, 'shown first,', packed.length, 'bytes');
