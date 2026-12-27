const goal = { apps: ['rxbuilder'], active: true, title: 'Upkeep', url: 'https://ko-fi.com/niccoreyes/goal?g=9', percent: 7, target: 500, currency: 'USD', asOf: '2026-12-27' };

/** The phone: one place for a reminder, and its own permission. */
const mockPhone = { permission: 'ask' as 'ask' | 'on' | 'off', answer: true, day: null as string | null, asks: 0, plans: 0 };
const mockNotes: Record<string, string> = {};
const mockForm = {};
let mockToday = '2027-01-01';

jest.mock('../../src/kept', () => ({ readNote: (name: string) => mockNotes[name], writeNote: (name: string, text: string) => void (mockNotes[name] = text) }));
jest.mock('../../src/form', () => ({ form: { get: () => mockForm, subscribe: () => () => {} }, draftTrouble: { get: () => false } }));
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
async function open(day: string, answer: unknown = { goals: [goal] }, time = '10:00'): Promise<Support> {
  mockToday = day;
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse(`${day}T${time}:00Z`));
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
  for (const name of Object.keys(mockNotes)) delete mockNotes[name];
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
  // The day the phone showed it is not known, so the month starts now.
  expect(support.asked.get().quietUntil).toBe('2027-03-22');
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
    // The copy of before is still shown, with its own date.
    expect([support.goal.get()?.title, mockPhone.day]).toEqual(['Upkeep', '2027-01-31']);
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

test('the copy on the phone: shown at once, asked for again twice a day at most, and gone after two weeks', async () => {
  await open('2027-01-01');
  expect(fetch).toHaveBeenCalledTimes(1);
  await open('2027-01-01', undefined, '21:59');
  expect(fetch).not.toHaveBeenCalled();
  let support = await open('2027-01-01', { goals: [{ ...goal, percent: 9 }] }, '22:00');
  expect([jest.mocked(fetch).mock.calls.length, support.goal.get()?.percent]).toEqual([1, 9]);
  // Without a connection each start asks once more, and the copy stays.
  support = await open('2027-01-15', 'offline');
  expect([jest.mocked(fetch).mock.calls.length, support.goal.get()?.percent]).toEqual([1, 9]);
  expect((await open('2027-01-16', 'offline')).goal.get()).toBeUndefined();
  // A clock that was put back.
  await open('2026-12-01');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('an old copy is shown, but does not remind', async () => {
  await open('2027-01-01');
  const support = await open('2027-01-05', 'offline');
  await support.remindByPhone(true);
  expect([support.goal.get()?.title, mockPhone.day]).toEqual(['Upkeep', null]);
  await open('2027-01-06');
  expect(mockPhone.day).toBe('2027-02-05');
});

test('a broken copy on the phone counts as none', async () => {
  mockNotes.goal = '{"goal":{"title":"x","url":"https://example.org"},"read":1}';
  expect((await open('2027-01-01', 'offline')).goal.get()).toBeUndefined();
});

test('an answer that is no use is not asked for again for half a day', async () => {
  await open('2027-01-01', { goals: 3 });
  await open('2027-01-01', undefined, '15:00');
  expect(fetch).not.toHaveBeenCalled();
  expect((await open('2027-01-02')).goal.get()?.title).toBe('Upkeep');
});

test('turned off while a plan is under way, none is left', async () => {
  const support = await open('2027-01-01');
  const on = support.remindByPhone(true);
  while (!support.asked.get().byPhone) await Promise.resolve();
  support.setReminders(false);
  await on;
  await settle();
  expect([mockPhone.day, support.asked.get().planned]).toEqual([null, undefined]);
});
