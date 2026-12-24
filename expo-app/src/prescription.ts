import { today } from './dates';

/** One line of the prescription, in printing order. */
export interface PrescriptionItem {
  key: string;
  /** FDA registration number. Empty for a custom medicine, or once its text no longer matches the list. */
  reg: string;
  generic: string;
  brand: string;
  strength: string;
  form: string;
  quantity: string;
  sig: string;
}

export interface PrescriberFields {
  doctorName: string;
  doctorSpecialty: string;
  clinicName: string;
  clinicAddress: string;
  doctorEmail: string;
  doctorPhone: string;
  /** PRC licence. */
  doctorLicence: string;
  doctorPtr: string;
  /** Needed only for dangerous drugs. */
  doctorS2: string;
}

export interface PrescriptionFields extends PrescriberFields {
  patientName: string;
  patientAge: string;
  patientSex: '' | 'male' | 'female';
  patientAddress: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  notes: string;
}

/** x and y in pad units, then milliseconds since the stroke began, from which the pen width follows. */
export type InkPoint = [x: number, y: number, ms: number];

export type Signature =
  | { kind: 'strokes'; width: number; height: number; strokes: InkPoint[][] }
  /** A PNG as a `data:image/png;base64,` address, from a photo or from the earlier web app. */
  | { kind: 'picture'; png: string };

export interface Prescription extends PrescriptionFields {
  id: string;
  patientId: string;
  items: PrescriptionItem[];
  signature: Signature | null;
}

export const NO_PRESCRIBER: PrescriberFields & { signature: null } = {
  doctorName: '',
  doctorSpecialty: '',
  clinicName: '',
  clinicAddress: '',
  doctorEmail: '',
  doctorPhone: '',
  doctorLicence: '',
  doctorPtr: '',
  doctorS2: '',
  signature: null,
};

/** An empty prescription dated today. Pass an earlier one to keep its prescriber and signature. */
export function blankPrescription(newId: () => string, earlier: PrescriberFields & Pick<Prescription, 'signature'> = NO_PRESCRIBER): Prescription {
  const prescriber = Object.fromEntries(
    Object.keys(NO_PRESCRIBER).map((name) => [name, earlier[name as keyof typeof NO_PRESCRIBER]]),
  ) as unknown as typeof NO_PRESCRIBER;
  return {
    ...prescriber,
    id: newId(),
    patientId: newId(),
    patientName: '',
    patientAge: '',
    patientSex: '',
    patientAddress: '',
    date: today(),
    notes: '',
    items: [],
  };
}

/** Changes one medicine. New wording drops the registration number, which would name another product. */
export function editItem(item: PrescriptionItem, patch: Partial<Omit<PrescriptionItem, 'key' | 'reg'>>): PrescriptionItem {
  const next = { ...item, ...patch };
  const same = (['generic', 'brand', 'strength', 'form'] as const).every((name) => next[name].trim() === item[name].trim());
  return same ? next : { ...next, reg: '' };
}

export function medicineName(item: PrescriptionItem): string {
  const brand = item.brand && item.brand.toLowerCase() !== 'none' ? `(${item.brand})` : '';
  return [item.generic, brand, item.strength, item.form].filter(Boolean).join(' ');
}
