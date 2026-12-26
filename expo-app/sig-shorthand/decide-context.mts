/**
 * Has a decision model answer small questions about meanings and dosage forms. The answers are kept in
 * `context-answers.tsv`, and `scripts/build-context-table.mts` turns them into the table that the app uses.
 *   node decide-context.mts      asks only what is not in the file yet. Needs TYPESAFE_API_KEY.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
const rows = (file: string) => readFileSync(join(here, file), 'utf8').trimEnd().split('\n').slice(1).map((line) => line.split('\t'));
const forms: Record<string, string> = JSON.parse(readFileSync(join(here, 'forms.json'), 'utf8'));
const LOG = join(here, 'context-answers.tsv');
const model = 'jev-1.16.0';
const TYPES: Record<string, string> = {
  unit: 'What one dose is counted in, such as a dosage form, a container or a volume',
  route: 'How the medicine gets into the body',
  site: 'The part of the body where it is put',
  frequency: 'How many times a day, a week or a shift',
  timing: 'A time of day, or before, with or after a meal',
  condition: 'Whether it is only taken when needed, as told, or again',
  disorder: 'A disease or infection',
  finding: 'A symptom, a sign or something the body does',
  medicine: 'A medicine or another substance',
  word: 'Another word, such as what to do with the medicine or what kind of product it is',
};
const senses = rows('senses.tsv').filter(([, , writes]) => writes !== '=');
const shorthand = rows('shorthand.tsv').filter(([status]) => status === 'ready');
const of = (...kinds: string[]) => shorthand.filter(([, kind]) => kinds.includes(kind!)).map(([, , , writes]) => writes!);
const from = (type: string) => senses.filter(([, kind]) => kind === type).map(([, , writes]) => writes!);
const units = [...new Set(['tablet', 'capsule', 'drop', 'puff', 'spray', 'nebule', 'ampoule', 'vial', 'mL', 'teaspoon', 'tablespoon', 'suppository', 'pessary', 'sachet', 'lozenge', 'patch', 'unit', 'softgel', ...from('unit')])];
const routes = [...new Set([...of('route'), ...from('route')])].filter((route) => !/^as a|oral/.test(route));
const sites = [...new Set([...of('site'), ...from('site'), 'both nostrils', 'skin'])].filter((site) => !/^(left|right)$/.test(site));

interface Question { subject: string; about: string; body: object; }
const questions: Question[] = [];
const noul = (subject: string, about: string, instructions: string) => questions.push({ subject, about, body: { type: 'noul', instructions } });
for (const [form, words] of Object.entries(forms)) {
  for (const unit of units) noul(`unit:${unit}`, form, `When a doctor writes how much to use of ${words}, could the amount be a number of ${unit === 'mL' ? 'mL' : `${unit}s`}?`);
  for (const route of routes) noul(`route:${route}`, form, `Is ${words} given ${route}?`);
  for (const site of sites) noul(`site:${site}`, form, `Is ${words} put in, into or on the ${site}?`);
  noul('meals', form, `Is ${words} swallowed, so that it matters whether it is taken before, with or after food?`);
}
for (const [order, list] of [['a', Object.entries(TYPES)], ['b', Object.entries(TYPES).reverse()]] as const)
  for (const [, , writes] of senses) questions.push({ subject: `type:${writes}`, about: `order ${order}`, body: { type: 'choice', instructions: `In the directions on a prescription, what does "${writes}" say?`, criteria: Object.fromEntries(list) } });
// Known answers.
for (const [form, right] of [['a tablet that is swallowed', 'by mouth'], ['eye drops', 'into the eye'], ['an injection', 'into the muscle'], ['a rectal suppository', 'into the rectum']]) noul('control:yes', `${form} ${right}`, `Is ${form} given ${right}?`);
for (const [form, wrong] of [['a tablet that is swallowed', 'into the ear'], ['eye drops', 'by mouth'], ['an injection', 'into the nose'], ['a rectal suppository', 'into the eye']]) noul('control:no', `${form} ${wrong}`, `Is ${form} given ${wrong}?`);

if (!existsSync(LOG)) writeFileSync(LOG, 'subject\tabout\tquestion\tanswer\tmodel\tdate\n');
const known = new Set(rows('context-answers.tsv').filter(([, , , answer]) => answer !== 'failed').map(([subject, about, question]) => `${subject}\t${about}\t${question}`));
const seen = new Set<string>();
const todo = questions.filter(({ subject, about, body }) => { const key = `${subject}\t${about}\t${(body as any).instructions}`; return !known.has(key) && !seen.has(key) && seen.add(key); });
let tokens = 0;
for (let i = 0; i < todo.length; i += 150) {
  const batch = todo.slice(i, i + 150);
  const response = await fetch('https://api.typesafe.ai/v1/systemone', { method: 'POST', headers: { Authorization: `Bearer ${process.env.TYPESAFE_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model, state: 'How medicines are given, and how doctors write directions on a prescription.', questions: Object.fromEntries(batch.map(({ body }, n) => [`q${n}`, body])) }), signal: AbortSignal.timeout(60_000) });
  const answers = response.ok ? ((await response.json()) as any) : undefined;
  if (!answers) console.error(`HTTP ${response.status}`);
  tokens += answers?.usage.input_tokens ?? 0;
  const day = new Date().toISOString().slice(0, 10);
  appendFileSync(LOG, batch.map(({ subject, about, body }, n) => {
    const answer = answers?.answers[`q${n}`];
    const said = !answer ? 'failed' : answer.type === 'noul' ? answer.noul.toFixed(3) : Object.entries(answer.probabilities as Record<string, number>).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, p]) => `${k} ${p.toFixed(3)}`).join(', ');
    return [subject, about, (body as any).instructions, said, model, day].join('\t') + '\n';
  }).join(''));
}
console.log({ asked: todo.length, tokens, costUsd: +(tokens * 0.021e-6).toFixed(4) });
