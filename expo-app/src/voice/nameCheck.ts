import { observable } from '../observable';
import { readKept, writeKept } from './keep';

/** Whether the names of spoken medicines may go to the terminology servers. Nothing goes before the doctor was told which ones. */
export type NameCheck = 'yes' | 'no' | undefined;

/** What is kept for a yes. The earlier 'yes' was for FHIRLab alone, so it is asked once more. */
const BOTH = 'yes-fhirlab-csiro';

function read(): NameCheck {
  try {
    const kept = readKept();
    return kept === BOTH ? 'yes' : kept === 'no' ? 'no' : undefined;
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
    writeKept(value === 'yes' ? BOTH : value);
  } catch {
    // Asked again next time.
  }
}
