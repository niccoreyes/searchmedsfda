import type { Drug } from './drugs/pack';
import { newId } from './ids';
import { observable } from './observable';
import { blankPrescription, editItem, type Prescription, type PrescriptionItem } from './prescription';
import { resumeDate, startDate } from './rxDate';
import { store } from './store/store';

/** The prescription being written. Kept outside React so a keystroke redraws one field only. */
const current = observable(blank());
let touched = false;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function blank(earlier?: Prescription): Prescription {
  return { ...blankPrescription(newId, earlier), date: startDate() };
}

function set(next: Prescription) {
  current.set(next);
  touched = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushDraft, 400);
}

/** Writes the unfinished form now. Called when the app is about to be hidden. */
export function flushDraft() {
  if (saveTimer === undefined) return;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  store.writeDraft(current.get()).catch((error) => console.warn('The draft was not kept.', error));
}

/** Brings back the last unfinished form, dated today, unless typing has already begun. */
export async function restoreDraft() {
  const draft = await store.readDraft();
  if (draft && !touched) current.set({ ...blank(), ...draft, date: startDate() });
}

/** Moves the date on when the app comes back on a later day, unless the doctor picked one. */
export function refreshDate() {
  const { date } = current.get();
  const next = resumeDate(date);
  if (next !== date) current.set({ ...current.get(), date: next });
}

const insert = (items: PrescriptionItem[], at: number, item: PrescriptionItem) => [...items.slice(0, at), item, ...items.slice(at)];
const setItems = (items: PrescriptionItem[]) => set({ ...current.get(), items });

export const form = {
  get: current.get,
  update: (patch: Partial<Prescription>) => set({ ...current.get(), ...patch }),
  /**
   * Loads a saved prescription, dated today. One from an earlier day becomes a new prescription for
   * the same patient, so that saving it leaves the record of that day as it was.
   */
  open(saved: Prescription) {
    const date = startDate();
    set(
      saved.date === date
        ? saved
        : { ...saved, date, id: newId(), items: saved.items.map((item) => ({ ...item, key: newId() })) },
    );
  },
  /** Starts the next patient and keeps the prescriber's own details. */
  startNew: () => set(blank(current.get())),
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
    setItems([...current.get().items, item]);
  },
  updateItem: (key: string, patch: Parameters<typeof editItem>[1]) =>
    setItems(current.get().items.map((item) => (item.key === key ? editItem(item, patch) : item))),
  /** Returns a function that puts the medicine back where it was. */
  removeItem(key: string): () => void {
    const { id, items } = current.get();
    const at = items.findIndex((item) => item.key === key);
    const removed = items[at];
    setItems(items.filter((item) => item.key !== key));
    return () => {
      // Undo must not reach into the next patient's prescription.
      if (removed && current.get().id === id) setItems(insert(current.get().items, at, removed));
    };
  },
  duplicateItem(key: string) {
    const { items } = current.get();
    const at = items.findIndex((item) => item.key === key);
    setItems(insert(items, at + 1, { ...items[at]!, key: newId() }));
  },
  moveItem(key: string, by: -1 | 1) {
    const items = [...current.get().items];
    const from = items.findIndex((item) => item.key === key);
    const to = from + by;
    if (to < 0 || to >= items.length) return;
    [items[from], items[to]] = [items[to]!, items[from]!];
    setItems(items);
  },
};

export const useForm = current.use;
