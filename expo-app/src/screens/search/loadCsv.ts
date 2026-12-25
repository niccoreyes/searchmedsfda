import { loadListFile } from '../../drugs/list';

/** Uses a chosen or dropped file. Returns what to tell the doctor. */
export async function loadCsv(name: string, read: () => Promise<string>): Promise<{ ok: boolean; message: string }> {
  if (!/\.csv$/i.test(name)) return { ok: false, message: `Choose a .csv file; ${name} is not one.` };
  try {
    const kept = await loadListFile(name, await read());
    return { ok: true, message: kept ? `Loaded ${name}.` : `Loaded ${name}, but it could not be stored and will be gone after a reload.` };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'The file could not be read.';
    return { ok: false, message: `${reason} The drug list was not changed.` };
  }
}
