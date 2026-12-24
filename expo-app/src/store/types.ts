import type { MedicationRequest, Patient } from 'fhir/r4';

import type { PrescriptionResources } from '../fhir/map';
import type { Prescription } from '../prescription';

/**
 * The only door to saved data. To swap in another storage layer, such as an encrypted one for
 * the web, write a class with these methods and export it from `store.web.ts` or `store.ts`.
 */
export interface FhirStore {
  readonly protection: 'encrypted' | 'not encrypted';
  /** Writes one patient and one prescription together, replacing that prescription's old lines. */
  save(resources: PrescriptionResources): Promise<void>;
  /** Most recently saved first. */
  patients(): Promise<Patient[]>;
  requestsFor(patientId: string): Promise<MedicationRequest[]>;
  countPatients(): Promise<number>;
  /** The unfinished form, kept so that a reload does not lose typing. */
  readDraft(): Promise<Prescription | undefined>;
  writeDraft(draft: Prescription): Promise<void>;
}

export const patientReference = (id: string) => `Patient/${id}`;
