import { readNote, writeNote } from '../kept';
import { observable } from '../observable';

/** An unfinished form is worth a word for a day. After that it waits quietly under Saved. */
const REMINDS = 24 * 60 * 60_000;
const NOTE = 'unfinished';
/** Goes up when the note changes here. */
const changes = observable(0);

/** Written in the open, because the app must know it while locked. It is a time and nothing else. */
function write(at: number) {
  writeNote(NOTE, String(at));
  changes.set(changes.get() + 1);
}
export const remindOfUnfinished = () => write(Date.now());
export const stopReminding = () => isReminding() && write(0);
export function isReminding(): boolean {
  const since = Date.now() - Number(readNote(NOTE) ?? 0);
  return since >= 0 && since < REMINDS;
}
export function useReminding(): boolean {
  changes.use((value) => value);
  return isReminding();
}
