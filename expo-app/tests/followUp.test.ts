import { followUpsIn } from '../src/followUp';

const from = '2026-12-29';
test.each<[string, string[]]>([
  ['Follow up on Jan 12, 2027', ['2027-01-12']],
  ['Ff-up Jan. 12', ['2027-01-12']],
  ['ff up 12 January 2027 with CBC result.', ['2027-01-12']],
  ['Return after 2 weeks.', ['2027-01-12']],
  ['Return after 7 days.\nBring the X-ray.', ['2027-01-05']],
  ['follow-up in 1 month', ['2027-01-29']],
  ['Follow up after two months', ['2027-02-28']],
  ['ff-up 1 week', ['2027-01-05']],
  ['f/u in a week', ['2027-01-05']],
  ['Balik after 3 days', ['2027-01-01']],
  ['Come back 2027-02-03', ['2027-02-03']],
  ['Follow up 01/13/2027', ['2027-01-13']],
  ['Follow up 1/2/27', ['2027-01-02', '2027-02-01']],
  ['On January 5, come back for the dressing', ['2027-01-05']],
  ['Come back in 3 days if there is still fever', ['2027-01-01']],
  // A year in two digits, and every sentence by itself.
  ['Follow up 12 Jan 27', ['2027-01-12']],
  ['Follow up Jan 12, 27', ['2027-01-12']],
  ['Follow up 12 Jan 45', []],
  ['Return after 1 week.\nFollow up after 2 weeks.', ['2027-01-05', '2027-01-12']],
  ['Follow up after 2 weeks.\nReturn after 1 week.', ['2027-01-12', '2027-01-05']],
  // Nothing that is unclear, past, or about something else.
  ['Return if fever lasts more than 3 days', []],
  ['Return if there is no better in 3 days', []],
  ['Follow up after 2-3 weeks', []],
  ['Rest for 3 days. LMP Dec 3', []],
  ['Follow up on Dec 1, 2026', []],
  ['Follow up 02/30/2027', []],
  ['Take for 7 days, then follow up', []],
  ['Follow up with cardiology', []],
  ['Follow up 1/2 tablet', []],
  ['', []],
])('%j names %j', (notes, days) => expect(followUpsIn(notes, from)).toEqual(days));

test('the last day of a month stays in the next one, and without a date nothing is worked out', () => {
  expect(followUpsIn('Follow up after 1 month', '2027-01-31')).toEqual(['2027-02-28']);
  expect(followUpsIn('Follow up after 1 month', '')).toEqual([]);
});
