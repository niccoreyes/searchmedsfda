import type { Address, HumanName, Patient } from 'fhir/r4';

import type { Prescription } from '../prescription';
import { toLocalDate } from '../dates';
import { AGE } from '../fhir/map';

/** What the form takes from a patient in a health record. */
export type RecordPatient = Pick<Prescription, 'patientName' | 'patientAge' | 'patientSex' | 'patientAddress'> & {
  /** As recorded: a day, a month or only a year. */
  birthDate: string;
  deceased: boolean;
};

export function readPatient(patient: Patient, today: string): RecordPatient {
  return {
    patientName: nameOf(patient.name ?? []),
    patientAge: patient.birthDate ? ageOn(patient.birthDate, today) : statedAge(patient),
    patientSex: patient.gender === 'male' || patient.gender === 'female' ? patient.gender : '',
    patientAddress: addressOf(patient.address ?? []),
    birthDate: patient.birthDate ?? '',
    deceased: Boolean(patient.deceasedBoolean || patient.deceasedDateTime),
  };
}

/** The one with the first of these uses, else the first that is still in use. */
function pick<T extends { use?: string }>(all: T[], ...uses: string[]): T | undefined {
  const current = all.filter(({ use }) => use !== 'old');
  return uses.map((use) => current.find((one) => one.use === use)).find(Boolean) ?? current[0];
}

export function nameOf(names: HumanName[]): string {
  const name = pick(names, 'official', 'usual');
  return tidy(name?.text || [...(name?.given ?? []), name?.family, ...(name?.suffix ?? [])].join(' '));
}

/** Philippine profiles keep the barangay, city or municipality, province and region in extensions of the address. */
const PLACES = ['barangay', 'city-municipality', 'province', 'region'] as const;

export function addressOf(addresses: Address[]): string {
  const address = pick(addresses, 'home');
  if (!address) return '';
  if (address.text) return tidy(address.text);
  const place = (name: (typeof PLACES)[number]) => {
    const found = address.extension?.find(({ url }) => url.toLowerCase().endsWith(`/${name}`));
    return found?.valueCoding?.display ?? found?.valueCodeableConcept?.text ?? found?.valueCodeableConcept?.coding?.[0]?.display ?? found?.valueString;
  };
  const parts = [
    ...(address.line ?? []),
    place('barangay'),
    address.city || place('city-municipality'),
    address.district || place('province'),
    address.state || place('region'),
    address.postalCode,
  ];
  return [...new Set(parts.map((part) => tidy(part ?? '')).filter(Boolean))].join(', ');
}

/** The age in years that the record gives when it knows no birth date. The record counts it on to today itself. */
function statedAge({ extension }: Patient): string {
  const { value, code, system, comparator } = extension?.find(({ url }) => url === AGE)?.valueAge ?? {};
  if (typeof value !== 'number' || !(value >= 0) || code !== 'a' || system !== 'http://unitsofmeasure.org' || comparator) return '';
  return String(value >= 2 ? Math.floor(value) : value);
}

/** Whether the record knows only the year or the month of birth. An age worked out from that can be off, see `ageOn`. */
export const isApproximate = (birthDate: string) => /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(birthDate);

/**
 * Days, then months until the second birthday, then years. From a year alone it is the difference of the years, and
 * from a month the difference of the months, as if the birthday of this year or month had passed.
 */
export function ageOn(birthDate: string, today: string): string {
  if (!/^\d{4}(-(0[1-9]|1[0-2])(-\d\d)?)?$/.test(birthDate) || birthDate > today) return '';
  if (birthDate.length === 4) return String(Number(today.slice(0, 4)) - Number(birthDate));
  const [year, month, day = 0] = birthDate.split('-').map(Number) as [number, number, number?];
  const [nowYear, nowMonth, nowDay] = today.split('-').map(Number) as [number, number, number];
  const months = (nowYear - year) * 12 + nowMonth - month - (nowDay < day ? 1 : 0);
  if (months >= 24) return String(Math.floor(months / 12));
  const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  if (months >= 1 || !day) return counted(months, 'month');
  return counted(Math.round((toLocalDate(today).getTime() - toLocalDate(birthDate).getTime()) / 86_400_000), 'day');
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const plain = (text: string) => tidy(text).toLocaleLowerCase();
export const sameName = (a: string, b: string) => plain(a) === plain(b);
