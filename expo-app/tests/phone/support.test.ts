const goal = { apps: ['rxbuilder'], active: true, title: 'Upkeep', url: 'https://ko-fi.com/niccoreyes/goal?g=9', percent: 7, target: 500, currency: 'USD', asOf: '2026-12-27' };

/** The phone: one place for a reminder, and its own permission. */
const mockPhone = { permission: 'ask' as 'ask' | 'on' | 'off', answer: true, day: null as string | null, asks: 0, plans: 0 };
const mockNote = { text: undefined as string | undefined };
let mockToday = '2027-01-01';

jest.mock('../../src/kept', () => ({ readNote: () => mockNote.text, writeNote: (_: string, text: string) => void (mockNote.text = text) }));
jest.mock('../../src/form', () => ({ form: { get: () => ({}), subscribe: () => () => {} }, draftTrouble: { get: () => false } }));
jest.mock('../../src/dates', () => ({ ...jest.requireActual('../../src/dates'), today: () => mockToday }));
jest.mock('../../src/support/phone', () => ({
  phone: {
    reminderState: async () => mockPhone.permission,
    planReminder: async (day: string) => void ((mockPhone.day = day), mockPhone.plans++),
    plannedReminder: async () => mockPhone.day,
    cancelReminder: () => void (mockPhone.day = null),
    ask: async () => (mockPhone.asks++, (mockPhone.permission = mockPhone.answer ? 'on' : 'off'), mockPhone.answer),
    tapped: () => false,
  },
}));

type Support = typeof import('../../src/support/support');
/** The app opened anew, on a day, with what the website answers. */
async function open(day: string, answer: unknown = { goals: [goal] }): Promise<Support> {
  mockToday = day;
  global.fetch = jest.fn(async () => {
    if (answer === 'offline') throw new TypeError('Network request failed');
    return { ok: true, json: async () => answer };
  }) as never;
  jest.resetModules();
  const support: Support = require('../../src/support/support');
  await support.lookForGoal();
  return support;
}
const settle = () => new Promise((done) => setImmediate(done));

beforeEach(() => {
  Object.assign(mockPhone, { permission: 'ask', answer: true, day: null, asks: 0, plans: 0 });
  mockNote.text = undefined;
});

test('nothing is asked and nothing is planned until someone turns it on', async () => {
  const support = await open('2027-01-01');
  expect([mockPhone.asks, mockPhone.day, support.goal.get()?.title]).toEqual([0, null, 'Upkeep']);
  expect(await support.remindByPhone(true)).toBe(true);
  expect([mockPhone.asks, mockPhone.day]).toEqual([1, '2027-01-31']);
});

test('the next one is planned only after the app was opened again, and never two', async () => {
  await (await open('2027-01-01')).remindByPhone(true);
  await open('2027-01-10');
  expect([mockPhone.day, mockPhone.plans]).toEqual(['2027-01-31', 1]);
  // It was shown, and the phone holds none now.
  mockPhone.day = null;
  const support = await open('2027-02-20');
  expect([mockPhone.day, mockPhone.plans]).toEqual(['2027-03-22', 2]);
  expect(support.asked.get().quietUntil).toBe('2027-03-02');
});

test('a tap on Support keeps both away for four months', async () => {
  const support = await open('2027-01-01');
  const opened = jest.spyOn((require('react-native') as typeof import('react-native')).Linking, 'openURL').mockRejectedValue(new Error('No browser'));
  await support.remindByPhone(true);
  support.openKofi();
  await settle();
  expect(opened).toHaveBeenCalledWith(goal.url);
  expect([mockPhone.day, support.asked.get().quietUntil]).toEqual(['2027-05-01', '2027-05-01']);
});

test('switched off, or “Don’t remind me”, cancels at once and stays so', async () => {
  const support = await open('2027-01-01');
  await support.remindByPhone(true);
  await support.remindByPhone(false);
  expect(mockPhone.day).toBeNull();
  await support.remindByPhone(true);
  expect(mockPhone.day).toBe('2027-01-31');
  support.setReminders(false);
  expect(mockPhone.day).toBeNull();
  await open('2027-06-01');
  expect(mockPhone.day).toBeNull();
});

test('a goal that ended cancels it, no connection or a broken file does not', async () => {
  await (await open('2027-01-01')).remindByPhone(true);
  for (const answer of ['offline', { goals: 3 }]) {
    const support = await open('2027-01-05', answer);
    expect([support.goal.get(), mockPhone.day]).toEqual([undefined, '2027-01-31']);
  }
  await open('2027-01-06', { goals: [{ ...goal, active: false }] });
  expect(mockPhone.day).toBeNull();
  // A new one for this app starts it again.
  await open('2027-01-07', { goals: [{ ...goal, apps: ['another'] }, { ...goal, title: 'New' }] });
  expect(mockPhone.day).toBe('2027-02-06');
});

test('refused: never asked again by itself, and the switch says where to allow it', async () => {
  mockPhone.answer = false;
  const support = await open('2027-01-01');
  expect(await support.remindByPhone(true)).toBe(true);
  expect([mockPhone.asks, mockPhone.day, support.byPhone.get()]).toEqual([1, null, 'no']);
  expect(await support.remindByPhone(true)).toBe(false);
  expect(mockPhone.asks).toBe(1);
  // Allowed in the settings of the phone.
  mockPhone.permission = 'on';
  expect(await support.remindByPhone(true)).toBe(true);
  expect(mockPhone.day).toBe('2027-01-31');
});

test('taken away later in the settings: nothing is planned and nothing is counted as shown', async () => {
  await (await open('2027-01-01')).remindByPhone(true);
  mockPhone.permission = 'off';
  mockPhone.day = null;
  const support = await open('2027-02-05');
  expect([mockPhone.day, mockPhone.asks, support.asked.get().quietUntil]).toEqual([null, 1, undefined]);
  await support.lookAtPhone();
  expect(support.byPhone.get()).toBe('no');
});
