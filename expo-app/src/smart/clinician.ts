import type { Practitioner, PractitionerRole, Organization } from 'fhir/r4';
import { NUMBERS, readSpecialties } from '../fhir/map';
import { specialtyText, type Prescription, type Specialty } from '../prescription';
import { addressOf, nameOf, sameName } from './patient';

export interface Clinician {
  reference: string;
  name: string;
  /** Not there when the record gives the clinician no clinic. Empty when it has one but not its name. */
  clinic?: string;
  licence: string;
  /** Only there when the record gives them. */
  clinicAddress?: string;
  specialties?: Specialty[];
  ptr?: string;
  s2?: string;
  email?: string;
  phone?: string;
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
  const named = org?.display?.trim();
  // With the name at hand only the address is missing, and that is not worth refusing the sign-in.
  const place = org?.reference ? await resource<Organization>(org.reference, ['Organization']).catch((error) => {
    if (!named) throw error;
  }) : undefined;
  const clinic = named || place?.name?.trim() || '';
  const clinicAddress = addressOf(place?.address ?? []);
  const specialties = user.resourceType === 'PractitionerRole' ? readSpecialties(user) : [];
  const number = (system: string) => doctor.identifier?.find(i => i.system === system)?.value?.trim();
  const licence = number(NUMBERS.doctorLicence);
  const ptr = number(NUMBERS.doctorPtr);
  const s2 = number(NUMBERS.doctorS2);
  const telecom = user.resourceType === 'PractitionerRole' && Array.isArray(user.telecom) ? user.telecom : [];
  const contact = (system: 'email' | 'phone') => {
    const available = telecom.filter((point) => point?.system === system && typeof point.value === 'string' && point.value.trim());
    const work = available.find(({ use }) => use === 'work');
    return (work ?? available.find(({ use }) => use === undefined))?.value?.trim();
  };
  const email = contact('email');
  const phone = contact('phone');
  return { reference: user.resourceType + '/' + user.id, name, ...(org && { clinic }), ...(clinicAddress && { clinicAddress }), ...(specialties.length && { specialties }), licence: licence || '', ...(ptr && { ptr }), ...(s2 && { s2 }), ...(email && { email }), ...(phone && { phone }) };
}

const wordsOf = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f.]/g, '').toLowerCase().split(/[\s,()'’-]+/).filter(Boolean);
/** Titles and letters after a name, such as "Dr." or "MD, FPCP". */
const TITLE = /^(dr|dra|doctor|md|mph|mba|msc|phd|rn|rmt|[fd]p[a-z]{1,4})$/;
/** The same person whatever the order, the titles and the initials. */
const personOf = (name: string) => wordsOf(name).filter((word) => word.length > 1 && !TITLE.test(word)).sort().join(' ') || wordsOf(name).join(' ');
const numberOf = (licence: string) => licence.replace(/[^0-9a-z]/gi, '').replace(/^0+/, '').toLowerCase();

/**
 * Where the form says something else than the record about the prescriber. What is left empty on the form says nothing,
 * and neither do spacing, capitals, titles or the order of a name. A record without a name cannot be checked against.
 */
export function differences(user: Clinician, rx: Prescription): ('name' | 'PRC number' | 'clinic')[] {
  return [
    ...(!user.name || (rx.doctorName.trim() && personOf(user.name) !== personOf(rx.doctorName)) ? (['name'] as const) : []),
    ...(user.licence && rx.doctorLicence.trim() && numberOf(user.licence) !== numberOf(rx.doctorLicence) ? (['PRC number'] as const) : []),
    // A clinician may practise without a fixed clinic, so only one that the record gives is compared.
    ...(user.clinic !== undefined && rx.clinicName.trim() && wordsOf(user.clinic).join(' ') !== wordsOf(rx.clinicName).join(' ') ? (['clinic'] as const) : []),
  ];
}

const isSamePerson = (user: Clinician, rx: Prescription) => differences(user, rx).every((field) => field === 'clinic');

type Details = Partial<Pick<Prescription, 'doctorName' | 'doctorLicence' | 'doctorPtr' | 'doctorS2' | 'doctorEmail' | 'doctorPhone' | 'doctorSpecialty' | 'specialties' | 'clinicName' | 'clinicAddress' | 'recordClinic'>>;

/**
 * What the record adds to the prescriber on the form. Nothing for a form of another prescriber, and what was typed stays.
 * Only a clinic that came from the record gives way to another one that was chosen there.
 */
export function detailsFor(user: Clinician | undefined, rx: Prescription): Details {
  if (!user || !isSamePerson(user, rx)) return {};
  const specialty = specialtyText(user.specialties ?? []);
  const typed = rx.doctorSpecialty.trim();
  return {
    ...(!rx.doctorName.trim() && { doctorName: user.name }),
    ...(user.licence && !rx.doctorLicence.trim() && { doctorLicence: user.licence }),
    ...(user.ptr && !rx.doctorPtr.trim() && { doctorPtr: user.ptr }),
    ...(user.s2 && !rx.doctorS2.trim() && { doctorS2: user.s2 }),
    ...(user.email && !rx.doctorEmail.trim() && { doctorEmail: user.email }),
    ...(user.phone && !rx.doctorPhone.trim() && { doctorPhone: user.phone }),
    ...(specialty && (!typed || typed === specialty) && { doctorSpecialty: specialty, specialties: user.specialties }),
    ...clinicFor(user, rx),
  };
}

function clinicFor({ clinic, clinicAddress = '' }: Clinician, { clinicName, clinicAddress: address, recordClinic: last }: Prescription): Details {
  if (!clinic) return {};
  const is = (name: string, place: string) => sameName(clinicName, name) && (!address.trim() || sameName(address, place));
  const fits = is('', '') || is(clinic, clinicAddress) || (last && is(last.clinicName, last.clinicAddress));
  if (!fits) return {};
  // The record may not say where the clinic is, this time or ever.
  const now = { clinicName: clinic, clinicAddress: clinicAddress || (sameName(clinicName, clinic) ? address : '') };
  return { ...now, recordClinic: now };
}

/** Whether another clinic was chosen in the record than the one it gave this form before. */
export const isAtAnotherClinic = (user: Clinician | undefined, rx: Prescription) => {
  const { clinicName } = detailsFor(user, rx);
  return Boolean(clinicName && rx.clinicName.trim() && !sameName(clinicName, rx.clinicName));
};

/** Whether nothing on the form speaks against the clinician who is signed in. */
export const matches = (user: Clinician | undefined, rx: Prescription) => Boolean(user && !differences(user, rx).length);
