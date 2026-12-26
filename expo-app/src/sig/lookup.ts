/** Looks up what an abbreviation can mean in the long list. The list is only opened when there is one to look up. */
import { readAbbreviations } from './abbreviations';

export interface Found {
  /** The likeliest, to choose from. */
  first: string[];
  /** All others. */
  more: string[];
}

const FIRST = 4;

/** One entry of the list, made by `scripts/build-shorthand-data.mts`: place, what it is about, meaning. */
export function find(list: string, typed: string, look: 'why' | 'caps', capitals: boolean): Found | undefined {
  const start = list.indexOf(`\n${typed}\t`);
  if (start < 0) return undefined;
  const [, word, ...entries] = list.slice(start + 1, list.indexOf('\n', start + 1)).split('\t');
  if (word && !capitals) return undefined;
  const meanings = entries.map((entry) => ({ place: Number(entry[0]), reason: entry[1] === 'r', words: entry.slice(2) }));
  const likely = meanings.filter(({ place }) => place < 9);
  // After "for" an illness or a symptom is meant.
  if (look === 'why') likely.sort((a, b) => Number(b.reason) - Number(a.reason) || a.place - b.place);
  const first = likely.filter(({ reason }) => look !== 'why' || reason).slice(0, FIRST);
  // After "for", even the unlikely ones can be opened. Capitals alone are too often just capitals.
  if (!first.length && look !== 'why') return undefined;
  return { first: first.map(({ words }) => words), more: [...likely, ...meanings.filter(({ place }) => place === 9)].filter((meaning) => !first.includes(meaning)).map(({ words }) => words) };
}

let list: Promise<string> | undefined;

export async function lookUp(typed: string, look: 'why' | 'caps', capitals: boolean): Promise<Found | undefined> {
  list ??= readAbbreviations();
  // Tried again with the next one.
  list.catch(() => (list = undefined));
  return find(await list, typed, look, capitals);
}
