/** What the form holds. The FHIR mapping and the printed page both start from this. */
export interface PrescriptionItem {
  key: string;
  reg: string;
  generic: string;
  brand: string;
  strength: string;
  form: string;
  quantity: string;
  sig: string;
}

export interface PrescriptionFields {
  patientName: string;
  patientAge: string;
  patientSex: '' | 'male' | 'female';
  patientAddress: string;
  /** YYYY-MM-DD */
  date: string;
  doctorName: string;
  doctorSpecialty: string;
  doctorAddress: string;
  doctorEmail: string;
  doctorPhone: string;
  doctorLicence: string;
  doctorPtr: string;
}

export interface Prescription extends PrescriptionFields {
  id: string;
  patientId: string;
  items: PrescriptionItem[];
  /** SVG path data in a SIGNATURE_WIDTH x SIGNATURE_HEIGHT box. */
  signature: string;
}

export const SIGNATURE_WIDTH = 600;
export const SIGNATURE_HEIGHT = 200;

export function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function medicineName(item: PrescriptionItem): string {
  const brand = item.brand && item.brand.toLowerCase() !== 'none' ? `(${item.brand})` : '';
  return [item.generic, brand, item.strength, item.form].filter(Boolean).join(' ');
}
