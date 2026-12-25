import { observable } from '../observable';
import type { RequestedTest } from '../prescription';
import { askFor, type Catalogue, type LabTest } from './catalogue';
import { readKept, writeKept } from './keep';

/** How this doctor writes lab requests. Never anything about a patient. */
export interface LabPrefs {
  /** Writes "CBC with platelet count" instead of "CBC w/ plt". */
  fullNames: boolean;
  /** The doctor's own instructions, by test. */
  notes: Record<string, string>;
  /** How often each test was asked for. */
  used: Record<string, number>;
}

const NONE: LabPrefs = { fullNames: false, notes: {}, used: {} };

function read(): LabPrefs {
  try {
    const { fullNames, notes, used } = JSON.parse(readKept() ?? '{}') as Partial<LabPrefs>;
    return { fullNames: fullNames === true, notes: { ...notes }, used: { ...used } };
  } catch {
    return NONE;
  }
}

const prefs = observable(read());
export const usePrefs = prefs.use;

/** Starts from what is kept, so that another tab's change is not lost. */
function change(patch: (now: LabPrefs) => Partial<LabPrefs>) {
  const now = read();
  const next = { ...now, ...patch(now) };
  prefs.set(next);
  try {
    writeKept(JSON.stringify(next));
  } catch (error) {
    console.warn('How you write lab requests could not be kept.', error);
  }
}

export const writtenName = (test: LabTest, full = prefs.get().fullNames) => (full ? test.name : test.short);

/** The test as this doctor writes it, with the doctor's own instructions if there are any. */
export const ask = (test: LabTest, optional = false): Omit<RequestedTest, 'key'> => ({
  ...askFor(test, optional),
  name: writtenName(test),
  preparation: prefs.get().notes[test.id] ?? test.preparation,
});

export const setFullNames = (fullNames: boolean) => change(() => ({ fullNames }));

/** Uses these instructions from now on. Without any, the ones of the app count again. */
export const rememberNote = (id: string, note?: string) =>
  change(({ notes: { [id]: _, ...others } }) => ({ notes: note === undefined ? others : { ...others, [id]: note } }));

export const countUse = (ids: string[]) =>
  change(({ used }) => ({ used: { ...used, ...Object.fromEntries(ids.map((id) => [id, (used[id] ?? 0) + 1])) } }));

/** Once may be chance. */
const HABIT = 3;

/** What this doctor asks for again and again, then what is asked for most everywhere. */
export function mostRequested({ top, byId }: Catalogue, used: LabPrefs['used']): LabTest[] {
  const own = Object.keys(used)
    .filter((id) => used[id]! >= HABIT && byId.has(id))
    .sort((a, b) => used[b]! - used[a]!)
    .map((id) => byId.get(id)!);
  return [...own, ...top.filter((test) => !own.includes(test))].slice(0, top.length);
}

/** The same request with the other kind of names. Lines in the doctor's own words stay as they are. */
export const renamed = <T extends RequestedTest>(tests: T[], { byId }: Catalogue, full: boolean): T[] =>
  tests.map((line) => {
    const test = byId.get(line.test);
    return test && line.name.trim() === writtenName(test, !full) ? { ...line, name: writtenName(test, full) } : line;
  });
