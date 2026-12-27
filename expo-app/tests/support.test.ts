import { readFileSync } from 'node:fs';

import { filled, finish, mayRemind, NEW, progress, QUIET, quietFor, readAsked, readGoal, type Goal } from '../src/support/rules';

const entry = { apps: ['rxbuilder'], active: true, title: 'iOS App Maintenance & AI tools', url: 'https://ko-fi.com/niccoreyes/goal?g=7', percent: 7, target: 500, currency: 'USD', asOf: '2026-12-27' };

test('the status file on the website is right, or says that there is no goal', () => {
  expect(readGoal(JSON.parse(readFileSync(`${__dirname}/../public/support.json`, 'utf8')))).toBeDefined();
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
