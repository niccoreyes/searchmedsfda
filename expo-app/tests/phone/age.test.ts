import { mayAsk } from '../../src/age/answer';

const mockPhone = { ageNeeded: jest.fn(), ageRange: jest.fn() };
const mockNotes: Record<string, string> = {};
jest.mock('expo-modules-core', () => ({ requireNativeModule: () => ({ ageNeeded: () => mockPhone.ageNeeded(), ageRange: () => mockPhone.ageRange() }) }));
jest.mock('../../src/kept', () => ({ readNote: (name: string) => mockNotes[name], writeNote: (name: string, text: string) => void (mockNotes[name] = text) }));

import { askAge, questionClosed, young } from '../../src/age/age';

const range = (lowest: number | null, highest: number | null) => ({ answer: 'shared', lowest, highest });
beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockPhone.ageNeeded.mockReset().mockResolvedValue(true);
  mockPhone.ageRange.mockReset().mockResolvedValue(range(18, null));
  for (const name of Object.keys(mockNotes)) delete mockNotes[name];
  young.set(false);
});

test('where no law asks for it, nobody is asked', async () => {
  mockPhone.ageNeeded.mockResolvedValue(false);
  await askAge();
  expect(mockPhone.ageRange).not.toHaveBeenCalled();
  young.set(true);
  await askAge(true);
  expect(young.get()).toBe(false);
});

test('only a clear answer under 18 closes the app, and a new answer opens it again', async () => {
  for (const [said, stop] of [
    [range(18, null), false],
    [range(null, 17), true],
    [range(null, null), false],
    [range(13, 15), true],
    [range(18, 20), false],
    [range(16, 17), true],
    [range(16, null), false],
  ] as const) {
    mockPhone.ageRange.mockResolvedValue(said);
    await askAge();
    expect([said, young.get()]).toEqual([said, stop]);
  }
});

test('a question that fails leaves things as they are', async () => {
  mockPhone.ageRange.mockRejectedValue(new Error('no network'));
  await askAge();
  expect(young.get()).toBe(false);
  young.set(true);
  await askAge(true);
  expect(young.get()).toBe(true);
  mockPhone.ageNeeded.mockRejectedValue(new Error('no store'));
  await askAge();
});

test('whoever does not want to say is left alone for a month, and nothing about an age is kept', async () => {
  await askAge();
  expect(mockNotes).toEqual({});
  mockPhone.ageRange.mockResolvedValue({ answer: 'declined', lowest: null, highest: null });
  await askAge();
  await askAge();
  expect([young.get(), mockPhone.ageRange.mock.calls.length, Object.keys(mockNotes)]).toEqual([false, 2, ['age-declined']]);
  expect(mockNotes['age-declined']).toMatch(/^\d{4}-\d\d-\d\d$/);
  await askAge(true);
  expect(mockPhone.ageRange).toHaveBeenCalledTimes(3);

  const day = 86_400_000;
  const then = Date.parse('2027-01-01T00:00:00Z');
  const note = new Date(then).toISOString();
  expect([mayAsk(undefined, then), mayAsk('?', then), mayAsk(note, then + 29 * day), mayAsk(note, then + 30 * day), mayAsk(note, then - day)]).toEqual([true, true, false, true, true]);
});

test('the tour waits for a question that is open, but not for a slow store', async () => {
  const done = jest.fn();
  let known: (needed: boolean) => void = () => {};
  let answer: (said: unknown) => void = () => {};
  mockPhone.ageNeeded.mockReturnValue(new Promise((resolve) => (known = resolve)));
  mockPhone.ageRange.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const asked = askAge();
  await questionClosed();

  known(true);
  await new Promise(setImmediate);
  void questionClosed().then(done);
  await new Promise(setImmediate);
  expect(done).not.toHaveBeenCalled();
  answer(range(18, null));
  await asked;
  expect(done).toHaveBeenCalledTimes(1);
  await questionClosed();
});
