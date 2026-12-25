/** A list the doctor supplies. Loaded only when one is chosen. */
import { drugsFromCsv } from './csv';
import { encodePack } from './pack';

export interface CsvList {
  /** The date the file says it was made, or empty. */
  version: string;
  packText: string;
}

/** Throws with a sentence that can be shown when the file is not a drug list. */
export function listFromCsv(text: string): CsvList {
  let drugs;
  try {
    drugs = drugsFromCsv(text).filter((drug) => drug.generic.trim() || drug.brand.trim());
  } catch (error) {
    throw new Error(`This is not an FDA drug list. ${(error as Error).message}.`);
  }
  if (!drugs.length) throw new Error('This file has column names but no drugs.');
  const version = /Updated\s+as\s+of\s+([^\r\n,"]+)/i.exec(text.slice(0, 2000))?.[1]?.trim() ?? '';
  return { version, packText: encodePack(version, drugs) };
}
