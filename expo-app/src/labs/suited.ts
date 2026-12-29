import type { PrescriptionFields } from '../prescription';

type Patient = Pick<PrescriptionFields, 'patientSex' | 'patientAge'>;

/** Outside these ages nothing is said about menstruation, pregnancy or breastfeeding. */
const FIRST_PERIOD = 8;
const PAST_MENOPAUSE = 60;

const UNITS = { y: 1, m: 12, w: 52, d: 365 };

/** The age in years, from what is typed in the age field. Missing when it cannot be told for sure. */
export function yearsOld(age: string): number | undefined {
  const [, count, unit = 'y'] = /^\s*(\d+(?:\.\d+)?)\s*(y|yrs?|years?|y\/?o|m|mos?|months?|w|wks?|weeks?|d|days?)?(?:\s+old)?\s*$/i.exec(age) ?? [];
  return count === undefined ? undefined : Number(count) / UNITS[unit[0]!.toLowerCase() as keyof typeof UNITS];
}

function about({ patientSex, patientAge }: Patient) {
  const age = yearsOld(patientAge);
  const fertile = patientSex !== 'male' && (age === undefined || (age >= FIRST_PERIOD && age < PAST_MENOPAUSE));
  return {
    female: patientSex === 'female',
    /** Whether menstruation, pregnancy and breastfeeding can apply. An unknown sex or age leaves them in. */
    fertile,
    /** A sentence about menstruation alone. It says whom it is for while the sex is not filled in. */
    period: (sentence: string) => (!fertile ? '' : patientSex ? sentence : `For women: ${sentence[0]!.toLowerCase()}${sentence.slice(1)}`),
    /** Whether the patient may be younger than this. */
    under: (years: number) => age === undefined || age < years,
  };
}

type Wording = (who: ReturnType<typeof about>) => string;

const say = (...sentences: (string | false)[]) => sentences.filter(Boolean).join(' ');

const CLEAN_CATCH = 'First morning or midstream clean-catch urine.';
const NO_MEAT = 'No heavy meat or hard exercise for 8–12 hours before.';
const WAIT = 'After menstruation, wait 3 full days.';
const CONTRAST = 'Creatinine result within the last 14 days needed.';
const FILMS = 'Bring earlier CT films and results.';
const BREASTS = 'on the breasts and underarms.';
const BLOOD = 'Not with bleeding hemorrhoids';
const CONTAINER = 'Get a container with preservative from the laboratory first, collect there if possible.';
const DAY_URINE = 'Discard the first urine, then collect all urine for 24 hours, the last one included. Keep on ice. Write the start and end times on the container.';

const contrast = (before: string): [string, Wording] => [
  `${before} ${CONTRAST} Check for allergies and pregnancy. ${FILMS}`,
  (who) => say(before, CONTRAST, who.fertile ? 'Check for allergies and pregnancy.' : 'Check for allergies.', FILMS),
];

const pregnancyFirst = (before: string, after: string): [string, Wording] => [
  say(before, 'Rule out pregnancy.', after),
  (who) => say(before, who.fertile && 'Rule out pregnancy.', after),
];

const fromAge = (years: number, rest: string): [string, Wording] => [
  say(`For ages ${years} and up.`, rest),
  (who) => say(who.under(years) && `For ages ${years} and up.`, rest),
];

/**
 * The app's own instructions that do not fit every patient, each by its full wording. `tests/suited.test.ts`
 * fails when the list of tests gets such a wording that is not here.
 */
export const WORDINGS = new Map<string, Wording>([
  [WAIT, (who) => who.period(WAIT)],
  [`${CLEAN_CATCH} ${WAIT}`, (who) => say(CLEAN_CATCH, who.period(WAIT))],
  [`${NO_MEAT} ${CLEAN_CATCH} ${WAIT}`, (who) => say(NO_MEAT, CLEAN_CATCH, who.period(WAIT))],
  [`After menstruation, wait 3 days. ${DAY_URINE}`, (who) => say(who.period('After menstruation, wait 3 days.'), DAY_URINE)],
  [`${CONTAINER} ${WAIT}`, (who) => say(CONTAINER, who.period(WAIT))],
  [
    'No vitamin C the day before. Not during menstruation. Write the date and time on the container and bring it within 1 hour.',
    (who) => say('No vitamin C the day before.', who.period('Not during menstruation.'), 'Write the date and time on the container and bring it within 1 hour.'),
  ],
  ['Not during menstruation.', (who) => who.period('Not during menstruation.')],
  [
    'Best 7–10 days after menstruation starts. Bring earlier ultrasound results.',
    (who) => say(who.period('Best 7–10 days after menstruation starts.'), 'Bring earlier ultrasound results.'),
  ],
  [
    `No deodorant, powder or lotion ${BREASTS} Best 7–10 days after menstruation starts. Rule out pregnancy, note implants on the request. Bring earlier films.`,
    (who) =>
      say(
        `No deodorant, powder or lotion ${BREASTS}`,
        who.period('Best 7–10 days after menstruation starts.'),
        who.fertile ? 'Rule out pregnancy, note implants on the request.' : 'Note implants on the request.',
        'Bring earlier films.',
      ),
  ],
  [
    `No deodorant, powder, perfume or lotion ${BREASTS} Best a week after menstruation. Rule out pregnancy, note implants or breastfeeding on the request. Bring earlier films.`,
    (who) =>
      say(
        `No deodorant, powder, perfume or lotion ${BREASTS}`,
        who.period('Best a week after menstruation.'),
        who.fertile ? 'Rule out pregnancy, note implants or breastfeeding on the request.' : 'Note implants on the request.',
        'Bring earlier films.',
      ),
  ],
  [
    'No tampons, douching or vaginal medicines for 24 hours before. Not during menstruation. Rule out pregnancy.',
    (who) => say('No tampons, douching or vaginal medicines for 24 hours before.', who.period('Not during menstruation.'), who.fertile && 'Rule out pregnancy.'),
  ],
  [
    `${BLOOD}, blood in the urine, or within 3 days of menstruation. Remove toilet cleaner and flush twice first. No special diet.`,
    (who) =>
      say(
        who.fertile ? `${BLOOD}, blood in the urine, or within 3 days of menstruation.` : `${BLOOD} or blood in the urine.`,
        'Remove toilet cleaner and flush twice first. No special diet.',
      ),
  ],
  [
    `No red meat, raw fruit or vegetables, alcohol or vitamin C for 3 days before. ${BLOOD}, blood in the urine, or within 3 days of menstruation.`,
    (who) =>
      say(
        'No red meat, raw fruit or vegetables, alcohol or vitamin C for 3 days before.',
        who.fertile ? `${BLOOD}, blood in the urine, or within 3 days of menstruation.` : `${BLOOD} or blood in the urine.`,
      ),
  ],
  contrast('Fast 4 hours.'),
  contrast('Fast 6 hours.'),
  contrast('Fast 6 hours. Full bladder needed.'),
  contrast('Full bladder needed. Fast 4 hours.'),
  pregnancyFirst('Fast at least 4 hours. Full bladder needed, within any fluid limit.', FILMS),
  pregnancyFirst('Full bladder needed, within any fluid limit.', FILMS),
  pregnancyFirst('Laxative the evening before. Nothing by mouth after the evening meal.', 'Bring earlier films.'),
  pregnancyFirst('', FILMS),
  pregnancyFirst('', 'Bring earlier films.'),
  [
    'No food, drinks or smoking for 2 hours before. Not for pregnancy, breastfeeding or children under 5.',
    (who) => {
      const not = [...(who.fertile ? ['pregnancy', 'breastfeeding'] : []), ...(who.under(5) ? ['children under 5'] : [])];
      const last = not.pop();
      return say('No food, drinks or smoking for 2 hours before.', !!last && `Not for ${not.length ? `${not.join(', ')} or ` : ''}${last}.`);
    },
  ],
  ['Fast 8 hours. Children do not have to fast.', (who) => say('Fast 8 hours.', who.under(18) && 'Children do not have to fast.')],
  fromAge(15, 'Fast 10–12 hours, water allowed. Limit yellow food such as carrots and pumpkin for 3–4 days, no alcohol. Wait 24 hours after a radioactive scan.'),
  fromAge(18, ''),
  fromAge(18, 'Fast 8–12 hours if possible. No fruit for 24 hours before.'),
  fromAge(18, 'No biotin (vitamin B7) for 8 hours before.'),
  fromAge(18, 'No seafood for 48 hours before.'),
  fromAge(2, 'Fast 8–12 hours, water allowed. No toothbrushing, mouthwash, gum, tobacco or coffee on the morning of collection.'),
  [
    'For ages 5 and up. Not within 2 weeks of antibiotics, within 48 hours of colonoscopy preparation, or during diarrhea or menstruation.',
    (who) =>
      say(
        who.under(5) && 'For ages 5 and up.',
        `Not within 2 weeks of antibiotics, within 48 hours of colonoscopy preparation, or during diarrhea${who.fertile ? ' or menstruation' : ''}.`,
      ),
  ],
  ['Not for babies of 60 days or younger.', (who) => say(who.under(61 / 365) && 'Not for babies of 60 days or younger.')],
  [
    'Not for children under 14 or patients on lithium. Use only the container the laboratory gives.',
    (who) => say(who.under(14) ? 'Not for children under 14 or patients on lithium.' : 'Not for patients on lithium.', 'Use only the container the laboratory gives.'),
  ],
  ['For female patients.', (who) => say(!who.female && 'For female patients.')],
  [
    'Wait 3 days after a rectal or prostate examination or a urinary catheter.',
    (who) => `Wait 3 days after a rectal ${who.female ? '' : 'or prostate '}examination or a urinary catheter.`,
  ],
]);

/**
 * The instructions as they fit this patient. Only the app's own wording is changed: whatever the doctor
 * writes or rewrites stays as it is. The request keeps the full wording, so another sex or age words it anew.
 */
export const suited = (preparation: string, patient: Patient): string => WORDINGS.get(preparation)?.(about(patient)) ?? preparation;
