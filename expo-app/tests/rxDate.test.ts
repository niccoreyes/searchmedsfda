import { fromLocalDate, toLocalDate, today } from '../src/dates';
import type * as FormModule from '../src/form';
import type { Prescription } from '../src/prescription';

let mockDraft: Prescription | undefined;
jest.mock('../src/store/store', () => ({
  store: { readDraft: async () => mockDraft, writeDraft: async (next: Prescription) => void (mockDraft = next) },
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

test('coming back after midnight moves an untouched date on', async () => {
  const { form, refreshDate } = await openApp();
  form.update({ patientName: 'Maria Santos' });
  at('2026-12-25T00:01:00');
  refreshDate();
  expect(form.get()).toMatchObject({ date: '2026-12-25', patientName: 'Maria Santos' });
});

test('a date the doctor picked stays when coming back, until the app is opened again', async () => {
  const { form, refreshDate, flushDraft } = await openApp();
  form.update({ date: '2026-12-20' });
  at('2026-12-25T00:01:00');
  refreshDate();
  expect(form.get().date).toBe('2026-12-20');
  flushDraft();
  expect((await openApp()).form.get().date).toBe('2026-12-25');
});

test('an emptied date is filled in when coming back', async () => {
  const { form, refreshDate } = await openApp();
  form.update({ date: '' });
  refreshDate();
  expect(form.get().date).toBe('2026-12-24');
});

test('opening a prescription of an earlier day makes a new one of today for the same patient', async () => {
  const { form } = await openApp();
  form.addDrug({ reg: 'DR-1', generic: 'Paracetamol', brand: 'None', strength: '', form: '', classification: '', category: '', manufacturer: '', expiry: '' });
  const saved = form.get();
  form.open(saved);
  expect(form.get()).toEqual(saved);
  at('2026-12-25T00:01:00');
  form.open(saved);
  expect(form.get()).toMatchObject({ date: '2026-12-25', patientId: saved.patientId });
  expect(form.get().id).not.toBe(saved.id);
  expect(form.get().items[0]!.key).not.toBe(saved.items[0]!.key);
});

test('the next patient gets today, even after a picked date', async () => {
  const { form } = await openApp();
  form.update({ date: '2026-12-20' });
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
