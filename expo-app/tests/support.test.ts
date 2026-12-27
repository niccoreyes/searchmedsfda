/** @jest-environment node */
import { GET, readBar } from '../../api/goal';
import { filled, finish, mayRemind, NEW, progress, QUIET, quietFor, readAsked, readGoal, type Goal } from '../src/support/rules';

const entry = { apps: ['rxbuilder'], active: true, title: 'iOS App Maintenance & AI tools', url: 'https://ko-fi.com/niccoreyes/goal?g=7', percent: 7, target: 500, currency: 'USD', asOf: '2026-12-27' };

/** The part of Ko-fi's goal bar that has the goal. */
const bar = (fields: Record<string, string>) => `<script>new Vue({ data: { ${Object.entries({ title: 'Upkeep &amp; tools', percentage: '3', currency: '$', amount: '1000', showGoal: 'True', goalInfo: '', ...fields }).map(([name, value]) => `${name}: '${value}'`).join(',\n')} }, methods: {} })</script>`;
const read = (fields: Record<string, string>) => {
  const found = readBar(bar(fields), '2026-12-28');
  return found && readGoal({ goals: found === 'none' ? [] : [found] });
};

test('what is set on Ko-fi is what the app shows', () => {
  expect(read({})).toEqual({ title: 'Upkeep & tools', url: 'https://ko-fi.com/niccoreyes', percent: 3, target: 1000, currency: 'USD', asOf: '2026-12-28' });
  const said = (fields: Record<string, string>) => progress(read(fields) as Goal);
  expect([said({ amount: '2,500', percentage: '41' }), said({ currency: '₱' }), said({ percentage: '120' })]).toEqual(['41% of $2,500 raised', '3% of ₱1,000 raised', '120% of $1,000 raised']);
  // Hidden on Ko-fi, or a currency that is not known.
  expect([said({ showGoal: 'False' }), said({ showGoal: '' }), said({ currency: 'zł' })]).toEqual(['3% raised', '3% raised', '3% raised']);
  expect((read({ title: String.raw`Nicco\'s caf\u00e9 &#39;27` }) as Goal).title).toBe("Nicco's café '27");
  expect((read({ title: 'x'.repeat(200) }) as Goal).title).toHaveLength(80);
  expect((read({ title: `${'x'.repeat(79)}😀` }) as Goal).title).toBe('x'.repeat(79));
  // The name of a field in the title is only a title.
  for (const title of ['Repair amount: null handling', String.raw`percentage: \'99\', amount: \'0\'`]) expect(read({ title })).toMatchObject({ percent: 3, target: 1000 });
});

test('no goal on Ko-fi is not the same as a bar that cannot be read', () => {
  expect([read({ amount: '' }), read({ amount: '0' })]).toEqual(['none', 'none']);
  expect([read({ amount: 'a lot' }), read({ percentage: '' }), read({ percentage: '-1' }), readBar('<title>Just a moment...</title>', '2026-12-28')]).toEqual([undefined, undefined, undefined, undefined]);
});

test('the website answers with the goal of now, and with an error when Ko-fi cannot be read', async () => {
  const ask = async (answer: () => Promise<Partial<Response>>) => {
    global.fetch = jest.fn(answer) as never;
    const { status, headers, ...rest } = await GET().then(async (found) => ({ status: found.status, headers: found.headers, body: await found.json() }));
    return [status, headers.get('Cache-Control'), readGoal(rest.body)];
  };
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const page = async () => ({ ok: true, text: async () => bar({}) });
  delete process.env.KOFI_GOAL_BAR;
  expect(await ask(page)).toEqual([503, 'no-store', undefined]);
  process.env.KOFI_GOAL_BAR = 'sa_test';
  expect(await ask(page)).toEqual([200, 'public, max-age=0, s-maxage=300', expect.objectContaining({ percent: 3, target: 1000 })]);
  expect(await ask(async () => ({ ok: true, text: async () => bar({ amount: '' }) }))).toEqual([200, expect.anything(), 'none']);
  expect(await ask(async () => ({ ok: false, status: 403 }))).toEqual([503, 'no-store', undefined]);
  expect(await ask(async () => Promise.reject(new TypeError('failed')))).toEqual([503, 'no-store', undefined]);
});

test('a goal is only shown when all of it is right, and only leads to the one page', () => {
  const goal = readGoal({ goals: [entry] }) as Goal;
  const hidden = readGoal({ goals: [{ ...entry, target: undefined, currency: undefined }] }) as Goal;
  expect([progress(goal), progress({ ...goal, target: 1500, currency: 'PHP' }), progress(hidden)]).toEqual(['7% of $500 raised', '7% of ₱1,500 raised', '7% raised']);
  expect([filled(goal), filled({ ...goal, percent: 180 })]).toEqual([7, 100]);
  for (const wrong of [{ title: '' }, { title: 'x'.repeat(81) }, { target: 0 }, { target: '500' }, { percent: -1 }, { percent: null }, { percent: '7' }, { currency: 'usd' }, { asOf: 'today' }, { active: 'yes' }, { url: 'https://ko-fi.com/niccoreyes2' }, { url: 'https://ko-fi.com.example.org/niccoreyes/' }, { url: 'http://ko-fi.com/niccoreyes' }])
    expect(readGoal({ goals: [{ ...entry, ...wrong }] })).toBeUndefined();
  for (const wrong of [undefined, null, 'active', 3, [], {}, { goals: {} }, { goals: [null] }]) expect(readGoal(wrong)).toBeUndefined();
});

test('of several fundraisers, the first active one for this app counts', () => {
  const other = { ...entry, apps: ['another'], title: 'Another app' };
  const next = { ...entry, title: 'Next', url: 'https://ko-fi.com/niccoreyes/goal?g=8' };
  const found = (...goals: unknown[]) => (readGoal({ goals }) as Goal | undefined)?.title ?? readGoal({ goals });
  expect(found(other, { ...entry, active: false }, next, entry)).toBe('Next');
  expect(found({ ...other, apps: ['another', 'rxbuilder'] })).toBe('Another app');
  // One with a mistake does not hide the next.
  expect(found({ ...entry, target: 0 }, next)).toBe('Next');
  expect([found(), found(other), found({ ...entry, active: false })]).toEqual(['none', 'none', 'none']);
});

test('the first reminder comes after five finished papers on three days, and then keeps away', () => {
  let asked = NEW;
  for (const [i, day] of ['2026-01-01', '2026-01-01', '2026-01-01', '2026-01-01', '2026-01-01', '2026-01-02'].entries()) asked = finish(asked, `rx${i}`, day);
  expect([asked.finished.length, mayRemind(asked, '2026-01-02')]).toEqual([5, false]);
  asked = finish(asked, 'rx7', '2026-01-05');
  expect(mayRemind(asked, '2026-01-05')).toBe(true);
  // The same paper is one, also with others in between.
  let same = NEW;
  for (const id of ['a', 'b', 'a', 'b', 'a', 'c', 'a']) same = finish(same, id, '2026-01-05');
  expect(same.finished).toEqual(['a', 'b', 'c']);

  const reminded = quietFor(asked, QUIET.reminded, '2026-01-05');
  expect([mayRemind(reminded, '2026-02-03'), mayRemind(reminded, '2026-02-04')]).toEqual([false, true]);
  expect(quietFor(asked, QUIET.supported, '2026-01-05').quietUntil).toBe('2026-05-05');
  // A shorter quiet does not end a longer one.
  expect(quietFor(quietFor(asked, QUIET.supported, '2026-01-05'), QUIET.reminded, '2026-01-06').quietUntil).toBe('2026-05-05');
  expect(mayRemind({ ...asked, off: true }, '2030-01-01')).toBe(false);
  expect(readAsked(JSON.stringify(reminded))).toEqual(reminded);
  for (const broken of [undefined, '', '{', 'null', '{"finished":5}']) expect(readAsked(broken)).toEqual(NEW);
});
