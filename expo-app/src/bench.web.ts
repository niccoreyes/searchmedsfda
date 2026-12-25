import { drugClient } from './drugs/client';
import { form } from './form';
import { newId } from './ids';
import { today } from './dates';
import type { Prescription } from './prescription';
import { savePrescription } from './save';
import { store } from './store/store';

declare global {
  interface Window {
    __rxBench?: typeof bench;
  }
}

async function timed<T>(work: () => Promise<T>): Promise<{ ms: number; value: T }> {
  const start = performance.now();
  const value = await work();
  return { ms: performance.now() - start, value };
}

/** Synthetic patient number `n`. Saving the same number again replaces it. */
function samplePatient(n: number): Prescription {
  return {
    id: `synthetic-rx-${n}`,
    patientId: `synthetic-${n}`,
    patientName: `Synthetic Patient ${n}`,
    patientAge: String(20 + (n % 60)),
    patientSex: n % 2 ? 'male' : 'female',
    patientAddress: `${n} Example Street, Sample City`,
    date: today(),
    doctorName: 'Sample Doctor, MD',
    doctorSpecialty: 'General Medicine',
    clinicName: 'Example Clinic',
    clinicAddress: '1 Example Clinic, Sample City',
    doctorEmail: 'doctor@example.com',
    doctorPhone: '000 0000',
    doctorLicence: '0000000',
    doctorPtr: '0000000',
    doctorS2: '',
    notes: '',
    signature: null,
    testNotes: '',
    tests: [],
    printPreparation: false,
    items: [
      { key: newId(), reg: 'SAMPLE-1', generic: 'Paracetamol', brand: '', strength: '500 mg', form: 'Tablet', quantity: '10', sig: '1 tablet every 6 hours as needed' },
    ],
  };
}

const bench = {
  /** `ms` is the full trip as the search box sees it, including the worker messages. */
  async search(query: string) {
    await drugClient.ready();
    const { ms, value } = await timed(() => drugClient.search(query));
    return { ms, total: value.total, first: value.rows.map((drug) => drug.reg) };
  },
  async savePatient(n: number) {
    const { ms } = await timed(() => savePrescription(samplePatient(n)));
    return { ms };
  },
  countPatients: () => store.countPatients(),
  async exportPng() {
    const { makePictures } = await import('./rx-page/output.web');
    const { ms, value } = await timed(() => makePictures(form.get()));
    const { width, height } = await createImageBitmap(value[0]!);
    return { ms, width, height };
  },
};

export function installBench() {
  window.__rxBench = bench;
}
