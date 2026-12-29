import type { Practitioner, PractitionerRole, Organization } from 'fhir/r4';
import type { Prescription } from '../prescription';
import { nameOf, sameName } from './patient';

export interface Clinician {
  reference: string;
  name: string;
  /** Not there when the record gives the clinician no clinic. Empty when it has one but not its name. */
  clinic?: string;
  licence: string;
}

// Parse references as data. Never resolve a supplied URL against the bearer token.
export async function resolveClinician(base: string, claim: unknown, read: (path: string) => Promise<unknown>): Promise<Clinician> {
  async function resource<T extends Practitioner | PractitionerRole | Organization>(value: unknown, types: string[]) {
    if (typeof value !== 'string') throw Error();
    const path = value.startsWith(base + '/') ? value.slice(base.length + 1) : value;
    const [, type, id] = /^(\w+)\/([A-Za-z0-9.-]{1,64})$/.exec(path) ?? [];
    if (!type || !types.includes(type) || !id || id === '.' || id === '..') throw Error();
    const item = await read('/' + path) as T;
    if (item.resourceType !== type || item.id !== id || item.active === false) throw Error();
    return item;
  }
  const user = await resource<Practitioner | PractitionerRole>(claim, ['Practitioner', 'PractitionerRole']);
  const doctor = user.resourceType === 'Practitioner' ? user : await resource<Practitioner>(user.practitioner?.reference, ['Practitioner']);
  const name = nameOf(doctor.name ?? []);
  const org = user.resourceType === 'PractitionerRole' ? user.organization : undefined;
  const clinic = org?.display?.trim() || (org?.reference ? (await resource<Organization>(org.reference, ['Organization'])).name?.trim() : '') || '';
  const licence = doctor.identifier?.find(i => i.system === 'https://rxbuilder.vercel.app/fhir/prc-licence')?.value;
  return { reference: user.resourceType + '/' + user.id, name, ...(org && { clinic }), licence: licence || '' };
}

/** Whether the form names the same clinician. A clinician may practise without a fixed clinic, so only one that the record gives is compared. */
export function matches(user: Clinician | undefined, rx: Prescription) {
  return Boolean(user && user.name && sameName(user.name, rx.doctorName)
    && (user.clinic === undefined || (user.clinic && sameName(user.clinic, rx.clinicName)))
    && user.licence && user.licence === rx.doctorLicence);
}
