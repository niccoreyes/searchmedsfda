import { fromLocalDate, toLocalDate, today } from '../src/dates';
import type * as FormModule from '../src/form';
import type { Prescription } from '../src/prescription';
import type * as SaveModule from '../src/save';
import type { KeptForm } from '../src/store/types';

let mockDraft: KeptForm | undefined;
/** When each saved prescription was saved last. */
const mockSaved = new Map<string, string>();
jest.mock('../src/store/store', () => ({
  store: {
    readDraft: async () => mockDraft,
    writeDraft: async (next: KeptForm) => void (mockDraft = next),
    lastSaved: async (id: string) => mockSaved.get(id),
    save: async ({ patient, requests }: { patient: { meta: { lastUpdated: string } }; requests: { groupIdentifier: { value: string } }[] }) =>
      void mockSaved.set(requests[0]!.groupIdentifier.value, patient.meta.lastUpdated),
  },
}));

const at = (manilaTime: string) => jest.setSystemTime(new Date(`${manilaTime}+08:00`));

/** Opens the app afresh, as after closing it. */
async function openApp(): Promise<typeof FormModule> {
  jest.resetModules();
  const app = require('../src/form') as typeof FormModule;
  await app.restoreDraft();
  return app;
}

beforeEach(() => {
  mockDraft = undefined;
  mockSaved.clear();
  jest.useFakeTimers();
  at('2026-12-24T23:59:00');
});
afterEach(() => jest.useRealTimers());

test('the tests run in Manila, where the day starts 8 hours before UTC', () => {
  expect(new Date().getTimezoneOffset()).toBe(-480);
  expect(today()).toBe('2026-12-24');
  at('2026-12-25T00:01:00');
  expect(new Date().toISOString()).toMatch(/^2026-12-24T16/);
  expect(today()).toBe('2026-12-25');
});

test('a day survives the trip through a date picker', () => {
  for (const day of ['2026-01-01', '2028-02-29', '2026-12-31']) expect(fromLocalDate(toLocalDate(day))).toBe(day);
});

const zinc = { reg: '', generic: 'Zinc', brand: '', strength: '', form: '', quantity: '', sig: '' };

test('coming back after midnight makes it a prescription of the new day, once', async () => {
  const { form, refreshDate } = await openApp();
  form.update({ patientName: 'Maria Santos' });
  form.addItems([zinc]);
  const { id, items } = form.get();
  refreshDate();
  expect(form.get()).toMatchObject({ id, items });
  at('2026-12-25T00:01:00');
  refreshDate();
  expect(form.get()).toMatchObject({ date: '2026-12-25', patientName: 'Maria Santos' });
  expect(form.get().id).not.toBe(id);
  expect(form.get().items[0]!.key).not.toBe(items[0]!.key);
  // A reload must find the same prescription, or saving twice would leave two.
  const moved = form.get();
  expect((await openApp()).form.get()).toEqual(moved);
});

test('two tabs that notice the new day by themselves have one prescription, not two', async () => {
  const first = await openApp();
  first.form.update({ patientName: 'Maria Santos' });
  first.form.addItems([zinc]);
  const second = await openApp();
  const kept = mockDraft;
  at('2026-12-25T00:01:00');
  first.refreshDate();
  second.refreshDate();
  expect(second.form.get()).toEqual(first.form.get());
  expect(first.form.get().id).toMatch(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/);
  // Nobody wrote, so nothing newer can have been replaced.
  expect(mockDraft).toBe(kept);
  at('2026-12-26T00:01:00');
  first.refreshDate();
  expect((await openApp()).form.get()).toEqual(first.form.get());
});

test('a date the doctor picked stays on a later day, until it has come', async () => {
  const { form, refreshDate } = await openApp();
  form.update({ patientName: 'Maria Santos' });
  form.pickDate('2026-12-26');
  const { id } = form.get();
  expect((await openApp()).form.get()).toMatchObject({ id, date: '2026-12-26', datePicked: true });
  at('2026-12-25T00:01:00');
  refreshDate();
  expect(form.get()).toMatchObject({ date: '2026-12-26', datePicked: true });
  expect(form.get().id).not.toBe(id);
  at('2026-12-26T09:00:00');
  expect((await openApp()).form.get()).toMatchObject({ date: '2026-12-26', datePicked: false });
  at('2026-12-27T09:00:00');
  expect((await openApp()).form.get().date).toBe('2026-12-27');
});

test('a form kept without its day is of the day it was last changed', async () => {
  const old = { id: 'a', patientId: 'b', patientName: 'Maria Santos', items: [{ ...zinc, key: 'm' }] } as unknown as Prescription;
  const open = async (date: string, changed: number) => {
    mockDraft = { rx: { ...old, date }, changed };
    return (await openApp()).form.get();
  };
  expect(await open('2026-12-24', Date.now())).toMatchObject({ id: 'a', date: '2026-12-24', patientName: 'Maria Santos', tests: [] });
  // Left behind by an app that stayed open over midnight.
  expect(await open('2026-12-23', Date.now())).toMatchObject({ date: '2026-12-24', id: expect.not.stringMatching(/^a$/) });
  expect(await open('2026-12-23', Date.now() - 864e5)).toMatchObject({ date: '2026-12-24', id: expect.not.stringMatching(/^a$/) });
  expect(await open('2027-01-05', Date.now() - 864e5)).toMatchObject({ date: '2027-01-05', id: expect.not.stringMatching(/^a$/) });
  expect(await open('2026-12-23', 0)).toMatchObject({ date: '2026-12-24' });
});

test('an emptied date is filled in when coming back', async () => {
  const { form, refreshDate } = await openApp();
  form.pickDate('');
  refreshDate();
  expect(form.get().date).toBe('2026-12-24');
});

test('opening a prescription of an earlier day makes a new one of today for the same patient', async () => {
  const { form } = await openApp();
  form.addDrug({ reg: 'DR-1', generic: 'Paracetamol', brand: 'None', strength: '', form: '', classification: '', category: '', manufacturer: '', expiry: '' });
  const saved = form.get();
  form.open(saved);
  // It is as it was saved.
  expect(form.get()).toEqual({ ...saved, done: { filed: true } });
  form.update({ notes: 'Rest.' });
  expect(form.get()).not.toHaveProperty('done');
  at('2026-12-25T00:01:00');
  form.open(saved);
  expect(form.get()).toMatchObject({ date: '2026-12-25', patientId: saved.patientId });
  expect(form.get().id).not.toBe(saved.id);
  expect(form.get().items[0]!.key).not.toBe(saved.items[0]!.key);
});

test('repeating takes the patient’s part from the record and the prescriber’s from the form', async () => {
  const { form } = await openApp();
  form.update({ patientName: 'Maria Santos', notes: 'Rest.', doctorName: 'Juan Dela Cruz, MD', doctorPtr: '0000001', signature: { kind: 'picture', png: 'old' } });
  form.addItems([zinc]);
  const saved = form.get();
  at('2027-01-02T09:00:00');
  form.startNew();
  form.update({ doctorPtr: '0000002', signature: null });
  form.open(saved);
  expect(form.get()).toMatchObject({ patientName: 'Maria Santos', notes: 'Rest.', doctorPtr: '0000002', signature: null, notesFrom: { notes: '2026-12-24' } });
  form.update({ patientAge: '34' });
  expect(form.get().notesFrom?.notes).toBe('2026-12-24');
  form.update({ notes: 'Rest more.' });
  expect(form.get().notesFrom?.notes).toBeFalsy();
  // A record of today is corrected with what it was saved with.
  form.open({ ...saved, date: '2027-01-02' });
  expect(form.get()).toMatchObject({ id: saved.id, doctorPtr: '0000001', signature: { png: 'old' } });
  expect(form.get().notesFrom).toBeUndefined();
});

test('saving replaces a record of today, never one of an earlier day', async () => {
  const { form } = await openApp();
  const { saveForm } = require('../src/save') as typeof SaveModule;
  form.update({ patientName: 'Maria Santos' });
  form.addItems([zinc]);
  const first = await saveForm();
  expect((await saveForm()).id).toBe(first.id);
  expect([...mockSaved.keys()]).toEqual([first.id]);

  // The app stayed on screen over midnight.
  at('2026-12-25T00:01:00');
  const second = await saveForm();
  expect(second.id).not.toBe(first.id);
  expect(second.date).toBe('2026-12-25');
  expect(form.get()).toBe(second);

  // Saved yesterday under the date of today.
  mockSaved.set('ahead', '2026-12-24T10:00:00Z');
  form.open({ ...second, id: 'ahead' });
  const third = await saveForm();
  expect(third.id).not.toBe('ahead');
  expect(third.items[0]!.key).not.toBe(second.items[0]!.key);
  expect((await saveForm()).id).toBe(third.id);
  expect(mockSaved.get('ahead')).toBe('2026-12-24T10:00:00Z');
});

test('the next patient gets today, even after a picked date', async () => {
  const { form } = await openApp();
  form.pickDate('2026-12-20');
  form.startNew();
  expect(form.get().date).toBe('2026-12-24');
});

test('Undo puts a removed medicine back in its place, and never into the next prescription', async () => {
  const { form } = await openApp();
  for (const generic of ['A', 'B', 'C']) {
    form.addDrug({ reg: generic, generic, brand: '', strength: '', form: '', classification: '', category: '', manufacturer: '', expiry: '' });
  }
  const names = () => form.get().items.map((item) => item.generic).join('');
  const undo = form.removeItem(form.get().items[1]!.key);
  expect(names()).toBe('AC');
  undo();
  expect(names()).toBe('ABC');
  const late = form.removeItem(form.get().items[0]!.key);
  form.startNew();
  late();
  expect(names()).toBe('');
});
