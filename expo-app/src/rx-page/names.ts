import { today } from '../dates';
import type { Prescription } from '../prescription';

/** The names the files are saved under, one per page. */
export function fileNames({ patientName }: Prescription, pages: number, type: 'png' | 'pdf'): string[] {
  const base = `rx-${(patientName.trim() || 'prescription').replace(/[\s/\\:]+/g, '_')}-${today()}`;
  return Array.from({ length: pages }, (_, i) => `${base}${pages > 1 ? `-page-${i + 1}-of-${pages}` : ''}.${type}`);
}
