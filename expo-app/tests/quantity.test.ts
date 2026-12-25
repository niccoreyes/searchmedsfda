import { quantityFor } from '../src/sig/quantity';

const TABLET = ['500 mg', 'Film-Coated Tablet'] as const;
const CAPSULE = ['500 mg', 'Capsule'] as const;
const SYRUP = ['250 mg/5 mL', 'Powder for Suspension'] as const;
const EYE = ['3 mg/mL (0.3% w/v)', 'Ophthalmic Solution (Drops)'] as const;
const PUFFS = ['100 mcg/dose (200 doses per container)', 'Metered Dose Inhaler'] as const;
const NONE = ['', ''] as const;
type Drug = readonly [strength: string, form: string];

const ideas = (words: string, [strength, form]: Drug) => quantityFor({ words, strength, form });

test.each<[sig: string, drug: Drug, quantity: string, why: string]>([
  // Whole units
  ['1 capsule three times a day for 7 days', CAPSULE, '21', '3 a day for 7 days'],
  ['1 tablet twice a day after meals for 7 days', TABLET, '14', '2 a day for 7 days'],
  ['Take 1 tablet by mouth once daily for 3 days.', TABLET, '3', '1 a day for 3 days'],
  ['Take one (1) tablet three times daily for seven days', TABLET, '21', '3 a day for 7 days'],
  ['1 tablet every 6 hours for 3 days', TABLET, '12', '4 a day for 3 days'],
  ['1 tablet every six hours x 5 days', TABLET, '20', '4 a day for 5 days'],
  ['2 tablets 3x a day x 5d', TABLET, '30', '6 a day for 5 days'],
  ['1 tablet 2x/day for 10 days', TABLET, '20', '2 a day for 10 days'],
  ['3 tablets/day for 10 days', TABLET, '30', '3 a day for 10 days'],
  ['For 7 days, take 1 tablet twice a day', TABLET, '14', '2 a day for 7 days'],
  ['1 tablet once a day, at bedtime for 2 weeks', TABLET, '14', '1 a day for 2 weeks'],
  ['1 tablet once a day for 1 month', TABLET, '30', '1 a day for 1 month (30 days)'],
  ['1 tablet daily for 3 months', TABLET, '90', '1 a day for 3 months (90 days)'],
  ['1 tablet twice daily for a week', TABLET, '14', '2 a day for 1 week'],
  ['1 tablet twice daily for a fortnight', TABLET, '28', '2 a day for 14 days'],
  ['1 tablet twice a day for 10 doses', TABLET, '10', '10 doses of 1'],
  ['1 suppository rectally at bedtime for 3 days', ['10 mg', 'Suppository'], '3', '1 a day for 3 days'],
  ['Insert 1 tablet vaginally at bedtime for 6 days', ['100 mg', 'Vaginal Tablet'], '6', '1 a day for 6 days'],
  ['1 lozenge every 4 hours for 2 days', ['2 mg', 'Lozenge'], '12', '6 a day for 2 days'],
  ['1 tab twice a day for 7 days', TABLET, '14', '2 a day for 7 days'],
  ['1 tablet twice a day for pain and fever for 7 days', TABLET, '14', '2 a day for 7 days'],
  // Halves
  ['1 1/2 tablets once a day before breakfast for 30 days', TABLET, '45', '1.5 a day for 30 days'],
  ['One and a half tablets once a day for 30 days', TABLET, '45', '1.5 a day for 30 days'],
  ['1½ tablets daily for 10 days', TABLET, '15', '1.5 a day for 10 days'],
  ['½ tablet once a day for 15 days', TABLET, '8', '0.5 a day for 15 days, rounded up'],
  ['half a tablet twice a day for 7 days', TABLET, '7', '1 a day for 7 days'],
  ['0.25 tablet daily for 30 days', TABLET, '8', '0.25 a day for 30 days, rounded up'],
  ['1/3 tablet three times a day for 7 days', TABLET, '7', '1 a day for 7 days'],
  // Times of the day
  ['1 tablet in the morning and 2 tablets at bedtime for 10 days', TABLET, '30', '3 a day for 10 days'],
  ['1 in the morning and 2 at night for 5 days', TABLET, '15', '3 a day for 5 days'],
  ['1 tablet in the morning, noon and evening for 5 days', TABLET, '15', '3 a day for 5 days'],
  ['1 tablet with breakfast, lunch and evening meal for 5 days', TABLET, '15', '3 a day for 5 days'],
  ['1 tablet in the morning after breakfast for 5 days', TABLET, '5', '1 a day for 5 days'],
  ['1 tablet every morning and every evening for 5 days', TABLET, '10', '2 a day for 5 days'],
  ['1 tablet twice a day, in the morning and at bedtime, for 5 days', TABLET, '10', '2 a day for 5 days'],
  ['1 tablet four times daily after meals and at bedtime for 5 days', TABLET, '20', '4 a day for 5 days'],
  ['1 capsule once a day 30 minutes before breakfast for 14 days', CAPSULE, '14', '1 a day for 14 days'],
  ['1 capsule once a day, before meals, for 14 days', CAPSULE, '14', '1 a day for 14 days'],
  // Rhythms longer than a day
  ['1 tablet every other day for 14 days', TABLET, '7', '1 every other day for 14 days'],
  ['2 tablets every other day for 7 days', TABLET, '8', '2 every other day for 7 days'],
  ['1 tablet every other day, at bedtime for 1 month', TABLET, '15', '1 every other day for 1 month (30 days)'],
  ['1 tablet every three days for 10 days', TABLET, '4', '1 every 3 days for 10 days'],
  ['1 tablet once a week for 12 weeks', TABLET, '12', '1 a week for 12 weeks'],
  ['4 tablets once a week for 4 weeks', TABLET, '16', '4 a week for 4 weeks'],
  ['1 tablet three times a week for 4 weeks', TABLET, '12', '3 a week for 4 weeks'],
  ['1 tablet three times a week on Monday, Wednesday and Friday for 4 weeks', TABLET, '12', '3 a week for 4 weeks'],
  ['1 tablet twice a day Monday through Friday for 2 weeks', TABLET, '20', '10 a week for 2 weeks'],
  ['1 tablet every Sunday for 28 days', TABLET, '4', '1 a week for 28 days'],
  ['1 tablet once a day 5 days a week for 2 weeks', TABLET, '10', '5 a week for 2 weeks'],
  ['1 capsule once a month for 3 months', CAPSULE, '3', '1 a month for 3 months'],
  ['Apply 1 patch every 72 hours for 30 days', ['25 mcg/Hour', 'Transdermal Patch'], '10', '1 every 3 days for 30 days'],
  // Several steps
  ['2 tablets now, then 1 tablet twice a day for 7 days', TABLET, '16', '2 once, then 2 a day for 7 days'],
  ['2 tablets once then 1 tablet once a day for 4 days', TABLET, '6', '2 once, then 1 a day for 4 days'],
  ['2 tablets on day 1, then 1 tablet daily on days 2 to 5', TABLET, '6', '2 once, then 1 a day for 4 days'],
  ['2 tablets once a day for 3 days, then 1 tablet once a day for 3 days', TABLET, '9', '2 a day for 3 days, then 1 a day for 3 days'],
  ['1 tablet 3 times a day for 3 days, then twice a day for 3 days, then once a day for 3 days, then stop', TABLET, '18', '3 a day for 3 days, then 2 a day for 3 days, then 1 a day for 3 days'],
  ['1 tablet twice a day for 7 days and 2 tablets at bedtime for 3 days', TABLET, '20', '2 a day for 7 days and 2 a day for 3 days'],
  // Ceilings
  ['1 tablet every 8 hours as needed for abdominal pain for 5 days', TABLET, '15', 'at most 3 a day for 5 days'],
  ['1 tablet every 4 to 6 hours as needed for pain for 3 days', TABLET, '18', 'at most 6 a day for 3 days'],
  ['1-2 tablets every six hours for 2 days', TABLET, '16', 'at most 8 a day for 2 days'],
  ['1 or 2 tablets three times a day for 5 days', TABLET, '30', 'at most 6 a day for 5 days'],
  ['1 tablet twice a day for 5 to 7 days', TABLET, '14', 'at most 2 a day for 7 days'],
  ['1 tablet every 4 hours as needed, maximum of 4 tablets a day, for 3 days', TABLET, '12', 'at most 4 a day for 3 days'],
  ['1 tablet as needed up to 3 times a day for 5 days', TABLET, '15', 'at most 3 a day for 5 days'],
  ['1 tablet every 4 hours as needed, not to exceed 5 in 24 hours, for 2 days', TABLET, '10', 'at most 5 a day for 2 days'],
  // Doses in mg
  ['500 mg three times a day for 7 days', CAPSULE, '21', '1 capsule a dose, 3 a day for 7 days'],
  ['1 g twice a day for 7 days', TABLET, '28', '2 tablets a dose, 4 a day for 7 days'],
  ['1,000 IU once a day for 30 days', ['1000 IU', 'Softgel Capsule'], '30', '1 capsule a dose, 1 a day for 30 days'],
  ['1 tablet (500 mg) twice a day for 7 days', TABLET, '14', '2 a day for 7 days'],
  // Liquids
  ['5 mL three times a day for 7 days', SYRUP, '105 mL', '15 mL a day for 7 days'],
  ['2.5 mL once a day at bedtime for 14 days', ['5 mg/5 mL', 'Syrup'], '35 mL', '2.5 mL a day for 14 days'],
  ['1 teaspoon twice a day for 7 days', SYRUP, '70 mL', '1 teaspoon as 5 mL, 10 mL a day for 7 days'],
  ['1 teaspoon (5 mL) twice a day for 7 days', SYRUP, '70 mL', '1 teaspoon as 5 mL, 10 mL a day for 7 days'],
  ['5 mL (1 teaspoon) twice a day for 7 days', SYRUP, '70 mL', '10 mL a day for 7 days'],
  ['1 tablespoon every 6 hours for 2 days', ['', 'Syrup'], '120 mL', '1 tablespoon as 15 mL, 60 mL a day for 2 days'],
  ['0.6 mL every 4 hours for 2 days', ['100 mg/mL', 'Suspension (Oral Drops)'], '7.2 mL', '3.6 mL a day for 2 days'],
  ['5 mL three times a day for 7 days', ['250 mg/5 mL, 60 mL', 'Powder for Suspension'], '2 bottles', '60 mL each, 105 mL: 15 mL a day for 7 days'],
  // Units the form does not name
  ['1 sachet dissolved in half a glass of water once a day for 5 days', ['600 mg', 'Powder for Oral Solution'], '5 sachets', '1 a day for 5 days'],
  ['1 nebule every 8 hours for 3 days', ['1 mg/mL (2.5 mg/2.5 mL)', 'Solution for Inhalation'], '9 nebules', '3 a day for 3 days'],
  ['1 vial intravenously once a day for 7 days', ['1 g', 'Powder for Injection (IM/IV)'], '7 vials', '1 a day for 7 days'],
  ['1 prefilled syringe subcutaneously once a day for 10 days', ['40 mg/0.4 mL', 'Solution for Injection (SC)'], '10 syringes', '1 a day for 10 days'],
  ['1 tablet twice a day for 7 days', ['50 mg Film-Coated Tablet', ''], '14', '2 a day for 7 days'],
  ['1 tablet twice a day for 7 days', NONE, '14 tablets', '2 a day for 7 days'],
  ['1 suppository daily for 7 days', NONE, '7 suppositories', '1 a day for 7 days'],
  // Containers whose content is stated
  ['2 puffs four times a day for 30 days', PUFFS, '2 inhalers', '200 doses each, 240 puffs: 8 a day for 30 days'],
  ['1 drop to both eyes four times a day for 7 days', ['0.3%, 5 mL', 'Eye drops'], '1 bottle', '5 mL each, 56 drops at 12 to 40 a mL: 8 a day for 7 days'],
  ['1 g to the affected area twice a day for 7 days', ['20 mg/g', 'Ointment'], '14 g', '2 g a day for 7 days'],
])('%s', (sig, drug, quantity, why) => {
  expect(ideas(sig, drug)).toEqual([{ kind: 'sig', quantity, title: `Quantity ${quantity}`, why }]);
});

test.each<[sig: string, drug: Drug, title: string, why: string]>([
  ['1 drop to both eyes four times a day for 7 days', EYE, '56 drops needed', '8 a day for 7 days'],
  ['5 drops to the right ear twice a day for 7 days', ['3 mg/mL', 'Otic Solution'], '70 drops needed', '10 a day for 7 days'],
  ['1 drop to the left eye every hour for 2 days', NONE, '48 drops needed', '24 a day for 2 days'],
  // 210 drops are 5.3 to 17.5 mL: two or four bottles.
  ['1 drop to the left eye 7 times a day for 30 days', ['0.5%, 5 mL', 'Eye drops'], '210 drops needed', '7 a day for 30 days'],
  ['1 drop to both eyes at bedtime for 30 days', ['0.005% (2.5 mL)', 'Ophthalmic Solution'], '60 drops needed', '2 a day for 30 days'],
  ['2 sprays in each nostril once a day for 30 days', ['50 mcg/actuation', 'Nasal Spray Suspension'], '120 sprays needed', '4 a day for 30 days'],
  ['10 units subcutaneously at bedtime for 30 days', ['100 IU/mL', 'Solution for Injection (SC)'], '300 units needed', '10 a day for 30 days, without priming'],
])('%s is only a note, because no container size is stated', (sig, drug, title, why) => {
  expect(ideas(sig, drug)).toEqual([{ kind: 'note', title, why }]);
});

test.each<[sig: string, drug: Drug, titles: string[], why: string]>([
  ['1 tablet once a day', TABLET, ['7 for 7 days', '14 for 14 days', '30 for 30 days'], '1 a day'],
  ['1/2 tablet once a day', TABLET, ['4 for 7 days, rounded up', '7 for 14 days', '15 for 30 days'], '0.5 a day'],
  ['1 tablet daily for maintenance', TABLET, ['7 for 7 days', '14 for 14 days', '30 for 30 days'], '1 a day'],
  ['1 tablet in the morning and 2 tablets at bedtime', TABLET, ['21 for 7 days', '42 for 14 days', '90 for 30 days'], '3 a day'],
  ['5 mL three times a day', SYRUP, ['105 mL for 7 days', '210 mL for 14 days', '450 mL for 30 days'], '15 mL a day'],
  ['1 tablet every other day', TABLET, ['7 for 14 days', '15 for 30 days'], '1 every other day'],
  ['1 tablet once a week', TABLET, ['4 for 4 weeks', '12 for 12 weeks'], '1 a week'],
  ['1 tablet every 2 weeks', TABLET, ['2 for 4 weeks', '6 for 12 weeks'], '1 every 14 days'],
  ['1 tablet once a month', TABLET, ['3 for 3 months', '6 for 6 months'], '1 a month'],
])('%s has no duration, so each chip names one', (sig, drug, titles, why) => {
  expect(ideas(sig, drug).map((idea) => [idea.kind, idea.title, idea.why])).toEqual(titles.map((title) => ['days', title, why]));
});

test.each<[sig: string, drug?: Drug]>([
  // Shorthand is for the reading to spell out, and "od" may be an eye.
  ['1 cap tid x 7 days', CAPSULE],
  ['1 capsule od for 7 days', CAPSULE],
  // Something is missing
  [''],
  ['Twice a day for 7 days'],
  ['1 tablet for 7 days'],
  ['1 tablet once'],
  ['1 tablet three times'],
  ['1 tablet twice a day for'],
  ['1 tablet twice a day for 7'],
  ['1 tablet twice a day and'],
  ['1 twice a day for 7 days', NONE],
  ['1 capsule before each meal for 5 days', CAPSULE],
  ['1 capsule after meals and at bedtime for 5 days', CAPSULE],
  ['1 tablet as needed'],
  ['1 tablet as needed for 5 days'],
  ['1 tablet every 6 hours as needed for fever'],
  ['1-2 tablets twice a day'],
  ['5 mL', SYRUP],
  // Something is not understood
  ['1 tablet twice a day as directed for 7 days'],
  ['1 tablet twice a day for 7 days sa umaga'],
  ['1 tablet twice a day for 7 days except Sunday'],
  ['1 tablet every 4 hours while awake for 5 days'],
  ['1 tablet daily for 21 days, 7 days off'],
  ['2 tablets once a day for 3 days, then taper'],
  ['2 tablets once a day then 1 tablet once a day for 3 days'],
  ['1 tablet twice a day for 3 days then as needed'],
  ['3 tablets daily, reduce by 1 every week, for 3 weeks'],
  ['1 tablet daily until January 5, 2027'],
  ['1 tablet daily from 1/5/2027 to 1/12/2027'],
  ['1 tablet twice a day for sevn days'],
  ['1 tablet twice a day for several days'],
  ['1 tablet twice a day, 8 in the morning and 8 in the evening for 7 days'],
  ['1 tablet at 8 in the morning for 7 days'],
  ['1 tablet once a day for blood pressure above 140/90 for 30 days'],
  ['1 tablet three times a day and as needed for 7 days'],
  ['1 tablet twice a day for 7 days, 2 refills'],
  ['1 tablet biweekly for 4 weeks'],
  ['2 half tablets once a day for 7 days'],
  ['1 tablet twice a day for pain, thereafter 1 tablet once a day for 5 days'],
  ['1 tablet twice a day for pain, alternate with another, for 5 days'],
  ['2 tablets now then 1 tablet daily for a total of 5 days'],
  // Words after "for" that are not a reason
  ['1 tablet twice a day for 7 days for patient and partner'],
  ['4 tablets single dose for husband and wife'],
  ['1 tablet three times a day for today'],
  ['1 tablet twice a day for tendays'],
  ['1 tablet twice a day for pitong araw'],
  ['1 tablet twice a day for pain and extra for fever for 5 days'],
  // It contradicts itself
  ['1 tablet daily once a week for 4 weeks'],
  ['1 tablet every 6 weeks for 28 days'],
  ['1 tablet three times a day every 6 hours for 5 days'],
  ['1 tablet three times a day at bedtime for 5 days'],
  ['1 tablet three times a day after meals and at bedtime for 5 days'],
  ['1 tablet three times a week on Monday and Friday for 4 weeks'],
  ['1 tablet in the evening, at bedtime for 5 days'],
  ['2 tablets now for 7 days'],
  ['1 tablet (250 mg) twice a day for 7 days'],
  ['1 teaspoon (10 mL) twice a day for 7 days', SYRUP],
  // It has no whole answer
  ['1 tablet every 5 hours for 3 days'],
  ['1 tablet once a week for 3 months'],
  ['1 tablet once a week for 10 days'],
  ['1/2 capsule twice a day for 7 days', CAPSULE],
  ['750 mg twice a day for 7 days'],
  ['500 mg twice a day for 7 days', ['500 mg/125 mg', 'Tablet']],
  ['250 mg three times a day for 7 days', SYRUP],
  // The form does not fit or cannot be counted
  ['1 capsule twice a day for 7 days', TABLET],
  ['1 tablet twice a day for 7 days', SYRUP],
  ['1 mL intramuscularly once a day for 5 days', ['100 mg/mL', 'Solution for Injection']],
  ['1 mL by intravenous route once a day for 5 days', NONE],
  ['Apply to the affected area three times a day for 7 days', ['20 mg/g', 'Ointment']],
  ['Apply a thin layer twice a day for 7 days', ['20 mg/g', 'Cream']],
  ['1 drop twice a day for 7 days', EYE],
  ['1 drop to the affected eyes twice a day for 7 days', EYE],
  ['1 drop to the left eye twice a day', EYE],
  ['10 drops four times a day for 5 days', ['40 mg/mL', 'Suspension (Oral Drops)']],
  ['1 spray once a day for 30 days', ['50 mcg/actuation', 'Nasal Spray']],
  ['2 puffs every 6 hours as needed', PUFFS],
  ['1 tablet once a day for 7 days', ['', 'Medical Gas']],
])('%s gets no quantity', (sig, drug = TABLET) => {
  expect(ideas(sig, drug)).toEqual([]);
});

test('a sig gets nothing misleading while it is still being typed', () => {
  const sig = '1 tablet twice a day after meals for 14 days';
  const offered = Array.from(sig, (_, i) => ideas(sig.slice(0, i + 1), TABLET).map(({ title }) => title).join());
  expect([...new Set(offered)]).toEqual(['', '14 for 7 days,28 for 14 days,60 for 30 days', 'Quantity 28']);
});
