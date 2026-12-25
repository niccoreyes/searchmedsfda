import { Platform } from 'react-native';

import { fromLocalDate, today } from './dates';
import type { Drug } from './drugs/pack';
import { newId } from './ids';
import { sameTest } from './labs/catalogue';
import { observable } from './observable';
import { blankPrescription, editItem, editTest, hasPatient, type NotesName, type Prescription, type PrescriptionItem, type RequestedTest } from './prescription';
import { asNew, onToday, withDay } from './rxDate';
import { store } from './store/store';
import type { KeptForm } from './store/types';
import { announceWrite, onOtherWrite } from './tabs';

/** The prescription being written. Kept outside React so a keystroke redraws one field only. */
const current = observable(blank());
let touched = false;
/** When the form was last changed. */
let changed = 0;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** Medicines whose registration number was dropped because their wording changed. */
const reworded = new Set<string>();

/** Why the form on screen is not being kept, if it is not. */
export const draftTrouble = observable<'' | 'other tab' | 'failed'>('');
// Writing on would replace what the other tab is writing, so the doctor chooses first.
onOtherWrite(() => draftTrouble.set('other tab'));

function blank(earlier?: Prescription): Prescription {
  return { ...blankPrescription(newId, earlier), day: today(), datePicked: false };
}

function set(next: Prescription) {
  current.set(next);
  touched = true;
  changed = Date.now();
  // Browsers write at once: a crash or a closed tab gives no warning. Phones wait a moment, without
  // letting later keystrokes put the write off.
  saveTimer ??= setTimeout(flushDraft, 200);
  if (Platform.OS === 'web') flushDraft();
}

/** Writes the unfinished form now. Called when the app is about to be hidden. */
export function flushDraft() {
  if (saveTimer === undefined) return;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  if (draftTrouble.get() !== 'other tab') write();
}

function keep() {
  store.writeDraft({ rx: current.get(), changed }).then(
    () => {
      if (draftTrouble.get() === 'failed') draftTrouble.set('');
    },
    () => draftTrouble.set('failed'),
  );
}

function write() {
  keep();
  announceWrite();
}

/** After another tab wrote: keep what is on this screen. */
export function keepThisTab() {
  draftTrouble.set('');
  write();
}

/** After another tab wrote: show what it kept. Returns a function that brings this screen's form back. */
export async function takeOtherTab(): Promise<() => void> {
  const mine = current.get();
  const theirs = await readKept();
  draftTrouble.set('');
  if (theirs) show(theirs);
  return () => form.replace(mine);
}

/** The form as it was kept, by this version or an earlier one. */
export async function readKept(): Promise<KeptForm | undefined> {
  const kept = await store.readDraft();
  if (!kept) return undefined;
  // Without a time, its own date says best which day it is of.
  const { rx, changed } = kept;
  return { rx: withDay(rx, changed ? fromLocalDate(new Date(changed)) : rx.date), changed };
}

/** A page the browser brings back with its Back button heard nothing while it was away. */
export async function noticeOtherWrite() {
  const kept = await store.readDraft();
  if (kept && kept.changed !== changed) draftTrouble.set('other tab');
}

function show(kept: KeptForm) {
  current.set({ ...blank(), ...kept.rx });
  changed = kept.changed;
  refreshDate();
}

/**
 * Brings back the last unfinished form, moved on to today, unless typing has already begun. Returns
 * whether there is a form now that must not be replaced.
 */
export async function restoreDraft(): Promise<boolean> {
  const kept = await readKept();
  if (kept && !touched) show(kept);
  return touched || kept !== undefined;
}

/** Moves the form on to today when the app comes back, and before anything is saved or printed. */
export function refreshDate() {
  const next = onToday(current.get());
  if (next === current.get()) return;
  current.set(next);
  // Kept at once, so that a reload finds this prescription and does not make another. Nobody
  // changed the form, so `changed` stays and the other tabs have nothing to choose between.
  if (hasPatient(next) && draftTrouble.get() !== 'other tab') keep();
}

const insert = <T>(items: T[], at: number, item: T): T[] => [...items.slice(0, at), item, ...items.slice(at)];
const setItems = (items: PrescriptionItem[]) => set({ ...current.get(), items });
const setTests = (tests: RequestedTest[]) => set({ ...current.get(), tests });

/** An empty prescription for the patient of a saved one, with the prescriber's details as they are now. */
function forPatientOf(saved: Prescription): Prescription {
  const { patientId, patientName, patientAge, patientSex, patientAddress } = saved;
  return { ...blank(current.get().doctorName ? current.get() : saved), patientId, patientName, patientAge, patientSex, patientAddress };
}

export const form = {
  get: current.get,
  update(patch: Partial<Prescription>) {
    const { notesFrom, ...rx } = current.get();
    set({ ...rx, ...(notesFrom && { notesFrom: { ...notesFrom, ...('notes' in patch && { notes: '' }), ...('testNotes' in patch && { testNotes: '' }) } }), ...patch });
  },
  pickDate: (date: string) => set({ ...current.get(), date, datePicked: date !== '' && date !== today() }),
  /** The doctor has seen where the notes are from. */
  keepNotes: (name: NotesName) => set({ ...current.get(), notesFrom: { ...current.get().notesFrom, [name]: '' } }),
  /**
   * Opens the record of today as it was saved, to correct it. One of another day is repeated: a new
   * prescription for the same patient, from the prescriber as they are now.
   */
  open(saved: Prescription) {
    const { date, items, tests, notes, testNotes, printPreparation } = saved;
    if (date === today()) return set({ ...saved, day: date, datePicked: false });
    const notesFrom = { ...(notes && { notes: date }), ...(testNotes && { testNotes: date }) };
    set(asNew({ ...forPatientOf(saved), items, tests, notes, testNotes, printPreparation, notesFrom }));
  },
  /** A new prescription for the same patient. */
  startFor: (saved: Prescription) => set(forPatientOf(saved)),
  /** Makes the form a prescription of its own, because the record with its id is of an earlier day. */
  detach: () => set(asNew(current.get())),
  /** Puts back a form that `open`, `startFor` or `startNew` replaced, or that was locked away. */
  replace: (earlier: Prescription) => set(onToday(earlier)),
  lastChange: () => changed,
  /** Takes the patient off the screen, and leaves writing that down to the caller. */
  clearPatient(prescriber: Prescription = current.get()) {
    reworded.clear();
    draftTrouble.set('');
    current.set(blank(prescriber));
  },
  /** Starts the next patient and keeps the prescriber's own details. */
  startNew: () => set(blank(current.get())),
  /** Returns a function that takes it out again. */
  addDrug(drug: Drug): () => void {
    const none = drug.brand.toLowerCase() === 'none';
    const item = {
      reg: drug.reg,
      // "Esomeprazole (as magnesium trihydrate)" is prescribed as "Esomeprazole".
      generic: drug.generic.replace(/\s*\([^)]*\)/g, '').trim() || drug.generic,
      brand: none ? '' : drug.brand,
      strength: drug.strength,
      form: drug.form,
      quantity: '',
      sig: '',
    };
    return form.addItems([item]);
  },
  /** Adds a medicine that is not in the list, and returns its key. */
  addCustom(generic = ''): string {
    const key = newId();
    setItems([...current.get().items, { key, reg: '', generic, brand: '', strength: '', form: '', quantity: '', sig: '' }]);
    return key;
  },
  /** Adds several at once, and returns a function that takes them out again. */
  addItems(items: Omit<PrescriptionItem, 'key'>[]): () => void {
    const added = items.map((item) => ({ ...item, key: newId() }));
    const { id } = current.get();
    const keys = new Set(added.map((item) => item.key));
    setItems([...current.get().items, ...added]);
    return () => {
      if (current.get().id === id) setItems(current.get().items.filter((item) => !keys.has(item.key)));
    };
  },
  updateItem: (key: string, patch: Parameters<typeof editItem>[1]) =>
    setItems(
      current.get().items.map((item) => {
        if (item.key !== key) return item;
        const next = editItem(item, patch);
        if (item.reg && !next.reg) reworded.add(key);
        return next;
      }),
    ),
  wasReworded: (key: string) => reworded.has(key),
  clearItems: () => setItems([]),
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
  /** Returns the key of the copy. */
  duplicateItem(key: string): string {
    const { items } = current.get();
    const at = items.findIndex((item) => item.key === key);
    const copy = { ...items[at]!, key: newId() };
    setItems(insert(items, at + 1, copy));
    return copy.key;
  },
  moveItem(key: string, by: -1 | 1) {
    const items = [...current.get().items];
    const from = items.findIndex((item) => item.key === key);
    const to = from + by;
    if (to < 0 || to >= items.length) return;
    [items[from], items[to]] = [items[to]!, items[from]!];
    setItems(items);
  },
  /** Adds lab tests, and returns a function that takes them out again. */
  addTests(tests: Omit<RequestedTest, 'key'>[]): () => void {
    const added = tests.map((test) => ({ ...test, key: newId() }));
    const { id } = current.get();
    const keys = new Set(added.map(({ key }) => key));
    setTests([...current.get().tests, ...added]);
    return () => {
      if (current.get().id === id) setTests(current.get().tests.filter(({ key }) => !keys.has(key)));
    };
  },
  updateTest: (key: string, patch: Parameters<typeof editTest>[1]) =>
    setTests(current.get().tests.map((test) => (test.key === key ? editTest(test, patch) : test))),
  /** Returns a function that puts back the lines this took off, and leaves what was asked for since. */
  setTests(tests: RequestedTest[]): () => void {
    const { id, tests: before } = current.get();
    setTests(tests);
    return () => {
      if (current.get().id !== id) return;
      const stayed = new Set(tests.map(({ key }) => key));
      const now = [...current.get().tests];
      before.forEach((line, at) => {
        if (stayed.has(line.key) || now.some((other) => other.key === line.key || sameTest(other, line))) return;
        // After the nearest line that stood above it, else at the top.
        const above = before.slice(0, at).map(({ key }) => key);
        now.splice(now.findLastIndex(({ key }) => above.includes(key)) + 1, 0, line);
      });
      setTests(now);
    };
  },
  moveTest(key: string, by: -1 | 1) {
    const tests = [...current.get().tests];
    const from = tests.findIndex((test) => test.key === key);
    const to = from + by;
    if (to < 0 || to >= tests.length) return;
    [tests[from], tests[to]] = [tests[to]!, tests[from]!];
    setTests(tests);
  },
};

export const useForm = current.use;
