/** The doctor's own sigs in saved prescriptions, by medicine and without the patient. */
import { medicineOf, type Request } from '../fhir/map';
import type { PrescriptionItem } from '../prescription';
import { dosedByPatient, mayRepeat } from './parts';

export type Named = Pick<PrescriptionItem, 'generic' | 'brand' | 'strength' | 'form'>;
export type Sigs = Map<string, string[]>;

const MOST = 3;
/** A longer one was most likely written for one patient. */
const LONGEST = 120;

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
/** The same medicine, strength and form. `undefined` when that is not certain, or the dose is worked out for each patient. */
export function keyOf({ generic, brand, strength, form }: Named): string | undefined {
  const name = plain(generic || brand);
  if (!name || !strength.trim() || !form.trim() || dosedByPatient({ generic: name, strength, form })) return undefined;
  return [name, strength, form].map(plain).join('\n');
}

/** For each medicine the sigs written most often, and of those the latest, first. */
export function sigsIn(requests: Request[]): Sigs {
  const found = new Map<string, Map<string, { sig: string; count: number; saved: string }>>();
  for (const request of requests) {
    if (request.resourceType !== 'MedicationRequest') continue;
    const item = medicineOf(request);
    const sig = item.sig.trim();
    const key = keyOf(item);
    if (!key || !sig || sig.length > LONGEST || !mayRepeat(sig, { ...item, generic: item.generic || item.brand })) continue;
    const saved = request.meta?.lastUpdated ?? '';
    const own = found.get(key) ?? new Map();
    const before = own.get(plain(sig));
    own.set(plain(sig), { sig: before && before.saved > saved ? before.sig : sig, count: (before?.count ?? 0) + 1, saved: before && before.saved > saved ? before.saved : saved });
    found.set(key, own);
  }
  const order = (own: Map<string, { sig: string; count: number; saved: string }>) =>
    [...own.values()].sort((a, b) => b.count - a.count || (a.saved < b.saved ? 1 : -1)).slice(0, MOST).map(({ sig }) => sig);
  return new Map([...found].map(([key, own]) => [key, order(own)]));
}
