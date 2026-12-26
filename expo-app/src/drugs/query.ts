/** What can be asked of the drug list. The filters are those of `main.js`. */
import type { Column, Drug } from './pack';

export const SEARCHED = ['generic', 'brand', 'strength', 'form', 'classification', 'category', 'manufacturer'] as const;
export type SearchField = 'all' | (typeof SEARCHED)[number];

export const COLUMN_TITLES: Record<Column, string> = {
  generic: 'Generic name',
  brand: 'Brand name',
  strength: 'Strength',
  form: 'Form',
  classification: 'Classification',
  category: 'Drug class',
  manufacturer: 'Manufacturer',
  reg: 'Reg. no.',
  expiry: 'Expiry',
};

/** In table order. */
export const SORTABLE = ['generic', 'brand', 'strength', 'form', 'category', 'classification', 'manufacturer', 'reg', 'expiry'] as const;

export interface Filters {
  onlyRx: boolean;
  onlyOtc: boolean;
  onlyGeneric: boolean;
  /** Only what is on the GAMOT list in effect. */
  onlyGamot: boolean;
  showVet: boolean;
  showSupplement: boolean;
  showDevice: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  onlyRx: false,
  onlyOtc: false,
  onlyGeneric: false,
  onlyGamot: false,
  showVet: false,
  showSupplement: false,
  showDevice: false,
};

/** Turns off every lock and shows every kind. */
export const NO_FILTERS: Filters = { ...DEFAULT_FILTERS, showVet: true, showSupplement: true, showDevice: true };

export interface SearchOptions extends Filters {
  field: SearchField;
  /** `best` puts what fits the typed words best first, and is by generic name when nothing is typed. `price` is that of the product itself, with those that have none at the end. `null` keeps the order of the list. */
  sort: Column | 'best' | 'price' | null;
  descending: boolean;
  page: number;
  perPage: number;
}

export const DEFAULT_OPTIONS: SearchOptions = {
  ...DEFAULT_FILTERS,
  field: 'all',
  sort: 'best',
  descending: false,
  page: 1,
  perPage: 50,
};

export const RX = 1;
export const OTC = 2;
export const GENERIC = 4;
export const VET = 8;
export const SUPPLEMENT = 16;
export const DEVICE = 32;

/** How the list marks some animal products by name: "(Vet.)" or "veterinary", also misspelt. */
const vetWords = (value: string) => (/veterina|\(\s*vet\b/.test(value) ? VET : 0);

/** Each flag depends on a few columns only, so it can be worked out once per distinct value. */
export const COLUMN_FLAGS = {
  // The FDA numbers animal products VR, VRP and so on. Most carry no other mark. A brand that only contains
  // "vet" says nothing: Levetra is for people.
  reg: (value: string) => (/^v/.test(value) ? VET : 0),
  classification: (value: string) =>
    (value.includes('prescription') || value === 'rx' ? RX : 0) |
    (value.includes('over-the-counter') || value.includes('otc') ? OTC : 0) |
    vetWords(value) |
    (value.includes('supplement') ? SUPPLEMENT : 0) |
    (value.includes('medical device') || value.includes('medicaldevice') ? DEVICE : 0),
  category: vetWords,
  brand: (value: string) =>
    (value === 'none' || value === '' ? GENERIC : 0) | vetWords(value),
  generic: vetWords,
};

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** The local time of an expiry date such as "02 October 2028". `NaN` when there is none. */
export function expiryTime(text: string): number {
  const parts = /^(\d{1,2}) ([a-z]+) (\d{4})$/i.exec(text.trim());
  if (!parts) return new Date(text).getTime();
  const month = MONTHS.indexOf(parts[2]!.toLowerCase());
  return month < 0 ? NaN : new Date(Number(parts[3]), month, Number(parts[1])).getTime();
}

/** A registration is good through its last day. One without a readable date is kept. */
export const isExpired = (expiry: string, now = Date.now()) => expiryTime(expiry) < new Date(now).setHours(0, 0, 0, 0);

export function expiresSoon({ expiry }: Pick<Drug, 'expiry'>, now = Date.now()): boolean {
  const months = (expiryTime(expiry) - now) / (1000 * 60 * 60 * 24 * 30);
  return !isExpired(expiry, now) && months < 6;
}
