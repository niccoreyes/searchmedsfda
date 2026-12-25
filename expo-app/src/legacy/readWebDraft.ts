import { blankPrescription, type Prescription, type PrescriptionFields, type PrescriptionItem, type Signature } from '../prescription';

/** Where the earlier web app keeps its draft and signature. Read them; never change or delete them. */
export const LEGACY_KEYS = { draft: 'rxBuilderSave_v2', signature: 'rxSignatureData' } as const;

const FIELDS = {
  clinic: 'clinicName',
  clinicAddr: 'clinicAddress',
  docName: 'doctorName',
  docSpecialty: 'doctorSpecialty',
  docEmail: 'doctorEmail',
  docPhone: 'doctorPhone',
  prc: 'doctorLicence',
  ptr: 'doctorPtr',
  s2: 'doctorS2',
  ptName: 'patientName',
  ptAge: 'patientAge',
  ptAddr: 'patientAddress',
  rxNotes: 'notes',
} as const satisfies Record<string, keyof PrescriptionFields>;

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const text = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '');

function parse(json: string | null): Record<string, unknown> {
  try {
    return record(JSON.parse(json ?? ''));
  } catch {
    return {};
  }
}

const picture = (value: unknown): Signature | null =>
  /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(text(value)) ? { kind: 'picture', png: text(value) } : null;

/**
 * Turns the two texts stored by the earlier web app into a prescription dated today, as loading a
 * draft does there. Returns nothing when there is nothing worth keeping. The signature stored on
 * its own is the newer one, so it wins.
 */
export function readWebDraft(draft: string | null, signatureData: string | null, newId: () => string): Prescription | undefined {
  const saved = parse(draft);
  const meta = record(saved.meta);
  const rx = blankPrescription(newId);
  for (const [from, to] of Object.entries(FIELDS)) rx[to] = text(meta[from]);
  const sex = text(meta.ptSex).toLowerCase();
  if (sex === 'male' || sex === 'female') rx.patientSex = sex;
  rx.signature = picture(signatureData) ?? picture(saved.signature);
  rx.items = (Array.isArray(saved.items) ? saved.items : []).map(record).flatMap((item): PrescriptionItem[] => {
    const medicine = {
      generic: text(item.genericName),
      brand: text(item.brandName),
      strength: text(item.strength),
      form: text(item.form),
      quantity: text(item.qty),
      sig: text(item.sig),
    };
    return Object.values(medicine).some(Boolean) ? [{ key: newId(), reg: '', ...medicine }] : [];
  });
  const { id, patientId, date, items, tests, signature, ...fields } = rx;
  return items.length || signature || Object.values(fields).some(Boolean) ? rx : undefined;
}
