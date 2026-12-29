import type { Patient } from 'fhir/r4';

import type { PrescriptionResources, Request } from '../fhir/map';
import type { observable } from '../observable';
import type { Prescription } from '../prescription';

/**
 * `none`: nobody has set up a lock, so nothing is saved yet.
 */
export type StoreState = 'none' | 'locked' | 'unlocked';

/** The unfinished form, and when it was last changed. */
export interface KeptForm {
  rx: Prescription;
  changed: number;
}

/** What was saved at one moment. Only the store that gave it can read it. */
export type Seen = { readonly at: unknown };
export class ChangedMeanwhile extends Error {}

/**
 * The only door to saved patients, which are always encrypted. Everything but the unfinished form
 * needs `unlocked`; otherwise, and whenever something cannot be read, the promise rejects with a
 * message for the doctor. It never answers with an empty list instead.
 */
export interface FhirStore {
  readonly state: Pick<ReturnType<typeof observable<StoreState>>, 'get' | 'use' | 'subscribe'>;
  /** Goes up when a patient or prescription was saved or deleted, also in another tab. */
  readonly written: Pick<ReturnType<typeof observable<number>>, 'subscribe'>;
  /** Writes one patient and one prescription together, replacing that prescription's old lines. */
  save(resources: PrescriptionResources): Promise<void>;
  /** Most recently saved first. `damaged` counts those that are there but cannot be read. */
  patients(): Promise<{ patients: Patient[]; damaged: number }>;
  /** Medicines and lab tests. */
  requestsFor(patientId: string): Promise<Request[]>;
  /** Those of every patient, without the ones that cannot be read. */
  requests(): Promise<Request[]>;
  /** All of it, for a backup. `damaged` counts the patients and prescriptions that cannot be read. */
  everything(): Promise<{ patients: Patient[]; requests: Request[]; damaged: number; seen: Seen }>;
  /**
   * Writes all of them or, when stopped at any moment, none. Each entry of `groups` replaces that prescription.
   * With `seen`, rejects with `ChangedMeanwhile` if anything was saved or deleted since then.
   */
  putAll(patients: Patient[], groups: Request[][], seen?: Seen): Promise<void>;
  /** When the prescription with this id was saved last. Empty if it is there but cannot be read. */
  lastSaved(id: string): Promise<string | undefined>;
  countPatients(): Promise<number>;
  deletePrescription(id: string): Promise<void>;
  /** With all their prescriptions. All of them or, when stopped at any moment, none. */
  deletePatients(ids: string[]): Promise<void>;
  deleteAll(): Promise<void>;
  /** Kept so that a reload or crash does not lose typing. */
  readDraft(): Promise<KeptForm | undefined>;
  writeDraft(form: KeptForm): Promise<void>;
}

export const patientReference = (id: string) => `Patient/${id}`;
