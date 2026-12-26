import { observable } from '../observable';
import { readKept, writeKept } from './keep';

/** When the last backup was made on this device, and when the reminder was closed. Nothing about a patient. */
interface Note {
  made?: string;
  closed?: string;
}
function read(): Note {
  try {
    const kept = JSON.parse(readKept() ?? '{}') as Record<string, unknown> | null;
    const date = (value: unknown) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : undefined);
    const [made, closed] = [date(kept?.made), date(kept?.closed)];
    return { ...(made && { made }), ...(closed && { closed }) };
  } catch {
    return {};
  }
}
export const backupNote = observable<Note>(read());

function set(note: Note) {
  backupNote.set(note);
  try {
    writeKept(JSON.stringify(note));
  } catch {
    // Then it reminds too early.
  }
}
/** `made` is when the records were read, so that a patient saved meanwhile still counts as new. */
export const noteBackup = (made: string) => set({ made });
export const closeReminder = () => set({ ...backupNote.get(), closed: new Date().toISOString() });
export const forgetBackup = () => set({});

const DAY = 86_400_000;
/** Seven days after a backup that newer records are missing from. Once closed, it stays away for 30 days. */
export function isDue({ made, closed }: Note, newest: string | undefined, now = Date.now()): boolean {
  if (!newest || (closed && now - Date.parse(closed) < 30 * DAY)) return false;
  return !made || (Date.parse(newest) > Date.parse(made) && now - Date.parse(made) > 7 * DAY);
}
