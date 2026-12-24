/** What can be asked of the drug list. The rules are those of `main.js` in today's app. */
import type { Column, Drug } from './pack';

export const SEARCHED = ['generic', 'brand', 'strength', 'form', 'classification', 'category', 'manufacturer'] as const;
export type SearchField = 'all' | (typeof SEARCHED)[number];

export const COLUMN_TITLES: Record<Column, string> = {
  generic: 'Generic name',
  brand: 'Brand name',
  strength: 'Strength',
  form: 'Form',
  classification: 'Classification',
  category: 'Category',
  manufacturer: 'Manufacturer',
  reg: 'Reg. no.',
  expiry: 'Expiry',
};

/** In table order. */
export const SORTABLE = ['generic', 'brand', 'strength', 'form', 'classification', 'manufacturer', 'reg', 'expiry'] as const;
export const PER_PAGE = [25, 50, 100, 200] as const;

export interface Filters {
  onlyRx: boolean;
  onlyOtc: boolean;
  onlyGeneric: boolean;
  showVet: boolean;
  showSupplement: boolean;
  showDevice: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  onlyRx: false,
  onlyOtc: false,
  onlyGeneric: false,
  showVet: false,
  showSupplement: false,
  showDevice: false,
};

/** Turns off every lock and shows every kind. */
export const NO_FILTERS: Filters = { ...DEFAULT_FILTERS, showVet: true, showSupplement: true, showDevice: true };

export interface SearchOptions extends Filters {
  field: SearchField;
  /** `null` keeps the order of the list. */
  sort: Column | null;
  descending: boolean;
  page: number;
  perPage: number;
}

export const DEFAULT_OPTIONS: SearchOptions = {
  ...DEFAULT_FILTERS,
  field: 'all',
  sort: 'generic',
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

/** Each flag depends on a few columns only, so it can be worked out once per distinct value. */
export const COLUMN_FLAGS = {
  classification: (value: string) =>
    (value.includes('prescription') || value === 'rx' ? RX : 0) |
    (value.includes('over-the-counter') || value.includes('otc') ? OTC : 0) |
    (value.includes('veterinary') ? VET : 0) |
    (value.includes('supplement') ? SUPPLEMENT : 0) |
    (value.includes('medical device') || value.includes('medicaldevice') ? DEVICE : 0),
  category: (value: string) => (value.includes('veterinary') ? VET : 0),
  brand: (value: string) =>
    (value === 'none' || value === '' ? GENERIC : 0) | (value.includes('(vet.)') || value.includes('vet') ? VET : 0),
  generic: (value: string) => (value.includes('(vet.)') || value.includes('veterinary') ? VET : 0),
};

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** The local time of an expiry date such as "02 October 2028". `NaN` when there is none. */
export function expiryTime(text: string): number {
  const parts = /^(\d{1,2}) ([a-z]+) (\d{4})$/i.exec(text.trim());
  if (!parts) return new Date(text).getTime();
  const month = MONTHS.indexOf(parts[2]!.toLowerCase());
  return month < 0 ? NaN : new Date(Number(parts[3]), month, Number(parts[1])).getTime();
}

export function expiryStatus(drug: Pick<Drug, 'expiry'>, now = Date.now()): 'expired' | 'soon' | undefined {
  if (!drug.expiry) return undefined;
  const months = (expiryTime(drug.expiry) - now) / (1000 * 60 * 60 * 24 * 30);
  return months < 0 ? 'expired' : months < 6 ? 'soon' : undefined;
}
