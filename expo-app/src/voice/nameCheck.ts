import { observable } from '../observable';
import { readKept, writeKept } from './keep';

/** Whether the names of spoken medicines may go to the terminology server. Nothing goes before the doctor was told. */
export type NameCheck = 'yes' | 'no' | undefined;

function read(): NameCheck {
  try {
    const kept = readKept();
    return kept === 'yes' || kept === 'no' ? kept : undefined;
  } catch {
    return undefined;
  }
}

const answer = observable<NameCheck>(read());
export const useNameCheck = () => answer.use((value) => value);
export const nameCheck = answer.get;

export function setNameCheck(value: 'yes' | 'no') {
  answer.set(value);
  try {
    writeKept(value);
  } catch {
    // Asked again next time.
  }
}
