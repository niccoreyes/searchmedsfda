import type { Patient } from 'fhir/r4';

import type { Request } from '../fhir/map';
import { patientReference } from '../store/types';
import { BackupTrouble, cleanGroup, cleanPatient, groupsOf, type Found, type Group, type Records } from './bulk';

/** What restoring would do. Nothing on the device is ever deleted by it. */
export interface Plan {
  /** To be written: what is not here yet, and what the backup has a newer version of. */
  patients: Patient[];
  groups: Group[];
  added: { patients: number; groups: number };
  /** Here and in the backup, and not the same. The newer one is kept. */
  fromBackup: string[];
  fromDevice: string[];
  same: number;
}

const time = (saved: string | undefined) => Date.parse(saved ?? '') || 0;
const nameOf = (patient: Patient | undefined) => patient?.name?.[0]?.text ?? '';

export function plan(found: Found, { patients, requests }: Records): Plan {
  const here = new Map(patients.map((patient) => [patient.id!, patient]));
  const groupsHere = new Map(groupsOf(requests));
  const groupOfLine = new Map(requests.map((request) => [request.id!, request]));
  const result: Plan = { patients: [], groups: [], added: { patients: 0, groups: 0 }, fromBackup: [], fromDevice: [], same: 0 };

  for (const patient of found.patients) {
    const own = here.get(patient.id!);
    if (!own) {
      result.patients.push(patient);
      result.added.patients++;
    } else if (same(() => cleanPatient(own), patient)) {
      result.same++;
    } else if (time(patient.meta?.lastUpdated) > time(own.meta?.lastUpdated)) {
      result.patients.push(patient);
      result.fromBackup.push(nameOf(patient));
    } else {
      result.fromDevice.push(nameOf(own));
    }
  }
  const named = new Map(found.patients.map((patient) => [patient.id!, patient]));
  for (const group of found.groups) {
    const lines = groupsHere.get(group.id);
    // The same line in two prescriptions would take it out of the one that is here.
    if (group.requests.some(({ id }) => groupOfLine.has(id!) && !lines?.some((line) => line.id === id))) {
      throw new BackupTrouble('This backup does not fit with what is saved here. Nothing was changed.');
    }
    const label = [nameOf(named.get(group.patientId)), group.requests[0]!.authoredOn].filter(Boolean).join(', ');
    if (!lines) {
      result.groups.push(group);
      result.added.groups++;
    } else if (lines[0]!.subject.reference !== patientReference(group.patientId)) {
      // It must not change whose it is, or leave the patient it is with here.
      result.fromDevice.push(label);
    } else if (same(() => cleanGroup(group.id, lines, here).requests, group.requests)) {
      result.same++;
    } else if (time(group.saved) > time(lines[0]!.meta?.lastUpdated)) {
      result.groups.push(group);
      result.fromBackup.push(label);
    } else {
      result.fromDevice.push(label);
    }
  }
  return result;
}

const byLine = (value: unknown) => (Array.isArray(value) ? [...(value as Request[])].sort((a, b) => (a.id! < b.id! ? -1 : 1)) : value);
function same(own: () => unknown, other: unknown): boolean {
  try {
    return JSON.stringify(byLine(own())) === JSON.stringify(byLine(other));
  } catch {
    // What is here cannot be read as the app would write it, so it is not the same.
    return false;
  }
}

/** Whether two plans for one backup do the same. What they write comes from the backup, so which ones is enough. */
export const isSame = (one: Plan, other: Plan) => briefly(one) === briefly(other);
const briefly = ({ patients, groups, ...rest }: Plan) => JSON.stringify([patients.map(({ id }) => id), groups.map(({ id }) => id), rest]);

export const isEmpty = ({ patients, groups }: Plan) => !patients.length && !groups.length;
