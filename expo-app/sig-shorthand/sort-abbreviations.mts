/**
 * Has a decision model answer small questions about every abbreviation and meaning, once. Fixed rules in
 * `rank-abbreviations.mts` turn the answers into an order. Only the published lists are sent.
 *   node sort-abbreviations.mts --dry            counts and estimates the cost, sends nothing
 *   node sort-abbreviations.mts --pilot 300      a sample, kept apart
 *   node sort-abbreviations.mts                  everything that is not in the log yet
 * Needs TYPESAFE_API_KEY. A rebuild of the app does not run this.
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const here = import.meta.dirname;
const { model, state, ask } = JSON.parse(readFileSync(join(here, 'questions.json'), 'utf8'));
const controls = JSON.parse(readFileSync(join(here, 'controls.json'), 'utf8'));
const pilot = process.argv.includes('--pilot') ? Number(process.argv[process.argv.indexOf('--pilot') + 1]) : 0;
const dry = process.argv.includes('--dry');
const LOG = join(here, pilot ? 'pilot.tsv' : 'answers.tsv');
const LIMIT = Number(process.env.JEV_LIMIT_USD ?? 4);
const PER_TOKEN = 0.021e-6;
const BATCH = 240;

type Item = { name: string; short: string; long: string; control: string };
const fill = (text: unknown, item: Item): any => JSON.parse(JSON.stringify(text), (_, v) => (typeof v === 'string' ? v.replaceAll('{short}', item.short).replaceAll('{long}', item.long) : v));
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const read = (file: string) => (existsSync(join(here, file)) ? readFileSync(join(here, file), 'utf8') : gunzipSync(readFileSync(join(here, `${file}.gz`))).toString());

let pairs = read('abbreviations.tsv').trimEnd().split('\n').slice(1).map((line) => line.split('\t') as [string, string, string]);
const real = new Set(pairs.map(([s, l]) => `${s}\t${l}`.toLowerCase()));
const all = pairs;
if (pilot) pairs = [...pairs].filter(([, , used]) => used.includes('n')).sort((a, b) => (hash(a.join()) < hash(b.join()) ? -1 : 1)).slice(0, pilot / 2).concat([...pairs].sort((a, b) => (hash(a.join()) < hash(b.join()) ? -1 : 1)).slice(0, pilot / 2));

const items = new Map<string, Item>();
const add = (name: string, short: string, long: string) => {
  const item = { name, short: ask[name].about === 'meaning' ? '' : short, long: ask[name].about === 'abbreviation' ? '' : long, control: '' };
  items.set(`${name}\t${item.short}\t${item.long}`, item);
};
for (const [short, long] of pairs) for (const name of Object.keys(ask)) add(name, short, long);

// The kept answers come first: they are not asked again, and new ones are added to them.
if (!pilot && !existsSync(LOG)) writeFileSync(LOG, gunzipSync(readFileSync(`${LOG}.gz`)));
const done = new Set<string>();
if (existsSync(LOG)) for (const line of readFileSync(LOG, 'utf8').split('\n')) { const [name, short, long, control, answer] = line.split('\t'); if (answer && answer !== 'failed' && !control) done.add(`${name}\t${short}\t${long}`); }
const todo = [...items].filter(([key]) => !done.has(key)).map(([, item]) => item).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

/** Known answers, different ones in every batch: right ones, and meanings that belong to another abbreviation. */
function plant(name: string, at: number): Item[] {
  const pick = <T,>(list: T[], n: number) => Array.from({ length: n }, (_, i) => list[(at * n + i) % list.length]!);
  if (name === 'usual') {
    const wrong = Array.from({ length: 8 }, (_, i) => {
      const [short] = controls.usual[(at * 5 + i * 3) % controls.usual.length];
      for (let j = at * 8 + i; ; j += 7919) { const long = all[(j * 104729) % all.length]![1]; if (long[0]!.toLowerCase() !== short[0].toLowerCase() && !real.has(`${short}\t${long}`.toLowerCase())) return { name, short, long, control: 'no' }; }
    });
    return [...pick<string[]>(controls.usual, 8).map(([short, long]) => ({ name, short: short!, long: long!, control: 'yes' })), ...wrong];
  }
  if (name === 'kind') return pick<string[]>(controls.kind, 12).map(([long, control]) => ({ name, short: '', long: long!, control: control! }));
  const word = (text: string, control: string) => ({ name, short: name === 'dosing' ? text : '', long: name === 'dosing' ? '' : text, control });
  return [...pick<string>(controls[name].yes, 5).map((t) => word(t, 'yes')), ...pick<string>(controls[name].no, 5).map((t) => word(t, 'no'))];
}
const batches: Item[][] = [];
for (const name of Object.keys(ask)) {
  const list = todo.filter((item) => item.name === name);
  for (let i = 0; i < list.length; i += BATCH) batches.push([...list.slice(i, i + BATCH), ...plant(name, batches.length)]);
}
const body = (batch: Item[]) => JSON.stringify({ model, state, questions: Object.fromEntries(batch.map((item, i) => { const { about, ...q } = ask[item.name]; return [`q${i}`, fill(q, item)]; })) });
const roughTokens = batches.reduce((sum, batch) => sum + body(batch).length / 3.6, 0);
console.log({ questions: todo.length, alreadyAnswered: done.size, requests: batches.length, roughTokens: Math.round(roughTokens), roughCostUsd: +(roughTokens * PER_TOKEN).toFixed(3), limitUsd: LIMIT });
if (dry) process.exit();
if (roughTokens * PER_TOKEN > LIMIT) throw new Error('Over the limit. Ask first.');

if (!existsSync(LOG)) writeFileSync(LOG, 'question\tabbreviation\tmeaning\tcontrol\tanswer\tmodel\tdate\n');
let tokens = 0, next = 0, failed = 0;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const number = (p: number) => String(+p.toFixed(3));
async function send(batch: Item[]) {
  let trouble = '';
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const response = await fetch('https://api.typesafe.ai/v1/systemone', { method: 'POST', headers: { Authorization: `Bearer ${process.env.TYPESAFE_API_KEY}`, 'Content-Type': 'application/json' }, body: body(batch), signal: AbortSignal.timeout(90_000) });
      if (!response.ok) {
        trouble = `HTTP ${response.status}`;
        // Long names take more room. Two halves then.
        if (response.status === 400 && batch.length > 20 && (await response.clone().text()).includes('max_tokens')) {
          await send(batch.slice(0, batch.length >> 1));
          return send(batch.slice(batch.length >> 1));
        }
        if (response.status < 500 && response.status !== 429) { trouble += ` ${(await response.text()).slice(0, 200)}`; break; }
        await wait((Number(response.headers.get('retry-after')) || 2 ** attempt) * 1000);
        continue;
      }
      const { answers, usage, model: used } = (await response.json()) as any;
      tokens += usage.input_tokens;
      const day = new Date().toISOString().slice(0, 10);
      appendFileSync(LOG, batch.map((item, i) => {
        const answer = answers[`q${i}`];
        const said = answer?.type === 'noul' ? number(answer.noul) : answer?.type === 'choice' ? Object.entries(answer.probabilities as Record<string, number>).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, p]) => `${k} ${number(p)}`).join(', ') : 'failed';
        return [item.name, item.short, item.long, item.control, said, used, day].join('\t') + '\n';
      }).join(''));
      return;
    } catch (error) { trouble = String(error); await wait(2 ** attempt * 1000); }
  }
  failed += batch.length;
  appendFileSync(LOG, batch.map((item) => [item.name, item.short, item.long, item.control, 'failed', model, new Date().toISOString().slice(0, 10)].join('\t') + '\n').join(''));
  console.error(`Failed: ${trouble}`);
}
const started = Date.now();
await Promise.all(Array.from({ length: Number(process.env.JEV_LANES ?? 6) }, async () => {
  while (next < batches.length && tokens * PER_TOKEN < LIMIT) { const at = next++; await send(batches[at]!); if (at % 100 === 99) console.log(`${at + 1}/${batches.length} ${tokens} tokens $${(tokens * PER_TOKEN).toFixed(3)} ${Math.round((Date.now() - started) / 1000)} s`); }
}));
console.log({ requests: batches.length, tokens, costUsd: +(tokens * PER_TOKEN).toFixed(4), failed, seconds: Math.round((Date.now() - started) / 1000) });
