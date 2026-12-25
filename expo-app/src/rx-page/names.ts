import { today } from '../dates';
import type { Sheet } from '../prescription';

/** The names the files are saved under, one per page. */
export function fileNames({ patientName, kind }: Sheet, pages: number, type: 'png' | 'pdf'): string[] {
  const [prefix, unnamed] = kind === 'labs' ? ['lab', 'request'] : ['rx', 'prescription'];
  const base = `${prefix}-${(patientName.trim() || unnamed).replace(/[\s/\\:]+/g, '_')}-${today()}`;
  return Array.from({ length: pages }, (_, i) => `${base}${pages > 1 ? `-page-${i + 1}-of-${pages}` : ''}.${type}`);
}

/** For files that go to somebody else. Their names are read on locked screens, so they leave out the patient. */
export const sentNames = (rx: Sheet, pages: number, type: 'png' | 'pdf') => fileNames({ ...rx, patientName: '' }, pages, type);
