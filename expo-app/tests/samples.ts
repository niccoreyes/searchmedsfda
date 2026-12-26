import type { Prescription, Signature } from '../src/prescription';

/** Made-up patients and prescriptions, always the same for the same number. */
const FAMILY = ['Dela Peña', 'Muñoz', 'Ibañez', 'Nuñez-Garcés', 'Reyes', 'Ong', 'Magsaysay-Güell', 'O’Brien', 'Santos', 'Bautista'];
const GIVEN = ['María Niña', 'José', 'Ana', 'Ñino', 'Renée', 'Jun-Jun', 'Ma. Luz', 'Zoë', 'Ben', 'Precious "Pim"'];
/** A drawn PNG of 2 by 2, as a photo of a signature would be. */
export const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGNgYGD4z8DAwMDEAAUADigBA1xXc1kAAAAASUVORK5CYII=';
const uuid = (kind: number, n: number, i = 0) => `${kind.toString(16).padStart(8, '0')}-${i.toString(16).padStart(4, '0')}-4000-8000-${n.toString(16).padStart(12, '0')}`;

const signatures = (n: number): Signature | null =>
  n % 3 === 0
    ? null
    : n % 3 === 1
      ? { kind: 'picture', png: PNG }
      : { kind: 'strokes', width: 600, height: 200, strokes: [Array.from({ length: 40 }, (_, i) => [10 + i * 3.25, 60 + ((i * n) % 37), i * 16]), [[300, 100, 0]]] };

export function sample(n: number, page = 0): { rx: Prescription; saved: string } {
  const patient = FAMILY[n % 10]!;
  return {
    saved: new Date(Date.UTC(2026, 0, 1) + (n * 97 + page * 13) * 3_600_000).toISOString(),
    rx: {
      id: uuid(2, n, page),
      patientId: uuid(1, n),
      patientName: `${GIVEN[(n * 7) % 10]} ${patient} ${n}`,
      patientAge: ['34', '6 months', '', '007', '1.5'][n % 5]!,
      patientSex: (['female', 'male', ''] as const)[n % 3]!,
      patientAddress: n % 4 ? `${n} Mabini St.\nBrgy. Sto. Niño, Parañaque` : '',
      date: n % 11 ? '2026-12-24' : '',
      doctorName: 'Sample Doctor, MD', doctorSpecialty: 'General Medicine', clinicName: n % 2 ? 'Sample Clinic' : '', clinicAddress: n % 2 || n % 4 === 0 ? '2 Clinic Road' : '',
      doctorEmail: 'doctor@example.com', doctorPhone: '000 0000', doctorLicence: '0001', doctorPtr: '', doctorS2: n % 2 ? 'S2-0003' : '',
      notes: n % 2 ? 'Return after 7 days.\nBring the X-ray, “if any” 🙂.' : '',
      testNotes: n % 5 ? '' : 'Fax the result.',
      printPreparation: n % 5 === 0,
      signature: signatures(n),
      items: n % 7 === 6 ? [] : [
        { key: uuid(3, n * 10 + page, 1), reg: 'DR-1', generic: 'Amoxicillin', brand: 'Samplemox', strength: '500 mg', form: 'Capsule', quantity: '21', sig: '1 capsule 3 times a day × 7 days' },
        { key: uuid(3, n * 10 + page, 2), reg: '', generic: 'Zinc oxide + calamine', brand: '', strength: '', form: 'Lotion', quantity: 'one bottle', sig: 'Apply ½ tsp twice a day' },
      ],
      tests: n % 7 && n % 2 ? [] : [
        { key: uuid(4, n * 10 + page, 1), test: 'fbs', name: 'Fasting Blood Sugar', codes: [{ code: '1558-6', name: 'Fasting glucose [Mass/volume] in Serum or Plasma' }], preparation: 'Fast 8 hours.', optional: true },
        { key: uuid(4, n * 10 + page, 2), test: 'na-k', name: 'Serum Electrolytes (Na,K)', codes: [{ code: '2951-2', name: 'Sodium [Moles/volume] in Serum or Plasma' }, { code: '2823-3', name: 'Potassium [Moles/volume] in Serum or Plasma' }], preparation: '', optional: false },
        { key: uuid(4, n * 10 + page, 3), test: '', name: 'Sample <i>assay</i>', codes: [], preparation: '', optional: false },
      ],
    },
  };
}
