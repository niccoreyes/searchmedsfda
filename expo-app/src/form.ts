import { useSyncExternalStore } from 'react';

import type { Drug } from './drugs/pack';
import { newId } from './ids';
import { today } from './dates';
import type { Prescription, PrescriptionItem } from './prescription';
import { store } from './store/store';

/** The prescription being written. Kept outside React so a keystroke redraws one field only. */
let current = blank();
let touched = false;
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function blank(doctor?: Prescription): Prescription {
  return {
    id: newId(),
    patientId: newId(),
    patientName: '',
    patientAge: '',
    patientSex: '',
    patientAddress: '',
    date: today(),
    doctorName: doctor?.doctorName ?? '',
    doctorSpecialty: doctor?.doctorSpecialty ?? '',
    doctorAddress: doctor?.doctorAddress ?? '',
    doctorEmail: doctor?.doctorEmail ?? '',
    doctorPhone: doctor?.doctorPhone ?? '',
    doctorLicence: doctor?.doctorLicence ?? '',
    doctorPtr: doctor?.doctorPtr ?? '',
    signature: doctor?.signature ?? '',
    items: [],
  };
}

function set(next: Prescription) {
  current = next;
  touched = true;
  listeners.forEach((listener) => listener());
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushDraft, 400);
}

/** Writes the unfinished form now. Called when the app is about to be hidden. */
export function flushDraft() {
  if (saveTimer === undefined) return;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  store.writeDraft(current).catch((error) => console.warn('The draft was not kept.', error));
}

/** Brings back the last unfinished form unless typing has already begun. */
export async function restoreDraft() {
  const draft = await store.readDraft();
  if (draft && !touched) {
    current = draft;
    listeners.forEach((listener) => listener());
  }
}

export const form = {
  get: () => current,
  update: (patch: Partial<Prescription>) => set({ ...current, ...patch }),
  open: (prescription: Prescription) => set(prescription),
  /** Starts the next patient and keeps the doctor's own details. */
  startNew: () => set(blank(current)),
  addDrug(drug: Drug) {
    const none = drug.brand.toLowerCase() === 'none';
    const item: PrescriptionItem = {
      key: newId(),
      reg: drug.reg,
      // "Esomeprazole (as magnesium trihydrate)" is prescribed as "Esomeprazole".
      generic: drug.generic.replace(/\s*\([^)]*\)/g, '').trim() || drug.generic,
      brand: none ? '' : drug.brand,
      strength: drug.strength,
      form: drug.form,
      quantity: '',
      sig: '',
    };
    set({ ...current, items: [...current.items, item] });
  },
  updateItem(key: string, patch: Partial<PrescriptionItem>) {
    set({
      ...current,
      items: current.items.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    });
  },
  removeItem: (key: string) =>
    set({ ...current, items: current.items.filter((item) => item.key !== key) }),
  duplicateItem(key: string) {
    const at = current.items.findIndex((item) => item.key === key);
    const items = [...current.items];
    items.splice(at + 1, 0, { ...items[at]!, key: newId() });
    set({ ...current, items });
  },
  moveItem(key: string, by: -1 | 1) {
    const items = [...current.items];
    const from = items.findIndex((item) => item.key === key);
    const to = from + by;
    if (to < 0 || to >= items.length) return;
    [items[from], items[to]] = [items[to]!, items[from]!];
    set({ ...current, items });
  },
};

export function useForm<T>(select: (prescription: Prescription) => T): T {
  const read = () => select(current);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    read,
  );
}
