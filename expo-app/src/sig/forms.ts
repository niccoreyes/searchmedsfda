/** Which kinds of medicine a dosage form can be, and what can be said about each. The table is in `sig-shorthand/`. */
import { FITS, FORMS } from './shorthand.generated';

export type Form = (typeof FORMS)[number];
/** `undefined`: nothing is known about the medicine. */
export type Forms = readonly Form[] | undefined;
export type Fit = 'yes' | 'no' | 'open';

const table = new Map(FITS.split('\n').map((line) => line.split('\t') as [string, string]));

/** Does this meaning, such as `site:right eye`, go with the medicine? */
export function fit(subject: string, forms: Forms): Fit {
  const signs = table.get(subject);
  if (!signs || !forms?.length) return 'open';
  const found = new Set(forms.map((form) => signs[FORMS.indexOf(form)]));
  return found.size > 1 ? 'open' : found.has('y') ? 'yes' : found.has('n') ? 'no' : 'open';
}

const ORAL: Form[] = ['tablet', 'capsule', 'lozenge', 'liquid', 'oral drops'];
export const EYE_SHOT = /vitre|intraocular|cameral|aflibercept|ranibizumab|bevacizumab|brolucizumab|faricimab|pegaptanib/;
const EYE = /op\w*h\w*mic|\beyes?\b|ocular|intravitreal/;
const RULES: [words: RegExp, forms: Form[]][] = [
  [/(?=.*(?:op\w*h\w*mic|\beyes?\b|ocular))(?=.*(?:ointment|\bgel\b|cream))/, ['eye ointment']],
  [/(?=.*(?:op\w*h\w*mic|\beyes?\b|ocular))(?=.*(?:\bear\b|otic\b))/, ['eye', 'ear']],
  [/op\w*h\w*mic|\beyes?\b|ocular/, ['eye']],
  [/\botic\b|\bears?\b|\baural\b/, ['ear']],
  [/\bnasal|nostril|\bnose\b/, ['nose']],
  [/nebul|solution for inhalation|suspension for inhalation|respiratory solution/, ['nebule']],
  [/(?=.*capsule)(?=.*inhal)/, ['inhaler', 'capsule']],
  [/inhal|metered|actuation|aerosol/, ['inhaler']],
  [/transderm|\bpatch|medicated plaster/, ['patch']],
  [/vagin|pessar/, ['vaginal']],
  [/rectal|enema/, ['rectal']],
  [/supposit/, ['rectal', 'vaginal']],
  [/inject|infus|\bi\.? ?[vm]\.?\b|\bs\.?c\.?\b|\bvials?\b|ampoule|pre-?filled|intrathec|cartridge|\bpens?\b/, ['injection']],
  [/oral drops|drops \(?oral|(?=.*(?:syrup|oral|suspension))(?=.*drops)/, ['oral drops']],
  [/lozenge|troche|sublingual|buccal|pastille/, ['lozenge']],
  [/tablet|caplet/, ['tablet']],
  [/capsule|soft ?gel/, ['capsule']],
  [/syrup|elixir|oral|suspension|granules|for solution|\bliquid\b|linctus/, ['liquid']],
  [/cream|topical|lotion|liniment|shampoo|soap|\bgel\b|external|cutaneous|\bwash\b|paint/, ['skin']],
  [/ointment/, ['skin', 'eye ointment']],
  [/mouth ?wash|gargle|rinse|\bpowder|sachet|liquid/, ['liquid']],
  [/drops?\b/, ['eye', 'ear', 'nose', 'oral drops']],
  [/solution|emulsion/, ['liquid', 'eye', 'ear', 'nebule', 'skin', 'injection']],
];

/** `texts`: the dosage form as written, or all the forms that the medicine is sold in. */
export function formsOf(texts: readonly string[], generic = ''): Forms {
  const found = new Set<Form>();
  for (const text of texts) for (const form of RULES.find(([words]) => words.test(text.toLowerCase()))?.[1] ?? []) found.add(form);
  if (!found.size && EYE.test(generic.toLowerCase())) found.add('eye');
  // Injected into the eye, so "OD" can be the right eye.
  if (found.has('injection') && EYE_SHOT.test(`${texts.join(' ')} ${generic}`.toLowerCase())) found.add('eye');
  if (!found.size && /\binsulin\b/i.test(generic)) found.add('injection');
  return found.size ? [...found] : undefined;
}

const BY_UNIT: Record<string, Form[]> = {
  tablet: ['tablet', 'lozenge', 'vaginal'],
  caplet: ['tablet'],
  capsule: ['capsule'],
  softgel: ['capsule'],
  drop: ['eye', 'ear', 'nose', 'oral drops'],
  puff: ['inhaler', 'nose'],
  inhalation: ['inhaler'],
  spray: ['nose', 'inhaler', 'skin'],
  nebule: ['nebule'],
  ampoule: ['injection', 'nebule'],
  vial: ['injection', 'nebule'],
  suppository: ['rectal', 'vaginal'],
  pessary: ['vaginal'],
  patch: ['patch'],
  mL: ['liquid', 'oral drops', 'injection', 'nebule'],
  teaspoon: ['liquid', 'oral drops'],
  tablespoon: ['liquid'],
  sachet: ['liquid'],
  lozenge: ['lozenge'],
  unit: ['injection'],
  'prefilled syringe': ['injection'],
};
const BY_ROUTE: [words: RegExp, forms: Form[]][] = [
  [/muscle|vein|intravenous|under the skin|into the skin|spinal|joint|abdominal/, ['injection']],
  [/by mouth/, ORAL],
  [/under the tongue|cheek/, ['lozenge', 'tablet', 'liquid', 'oral drops']],
  [/\beyes?\b/, ['eye', 'eye ointment']],
  [/\bears?\b/, ['ear']],
  [/nose|nostril/, ['nose']],
  [/nebulizer/, ['nebule']],
  [/inhaler/, ['inhaler']],
  [/rectum/, ['rectal']],
  [/vagina/, ['vaginal']],
  [/affected area|on the skin/, ['skin', 'eye ointment', 'patch']],
];

/** What the sentence itself says about the form: "1 tab" is a tablet, whatever the medicine. */
export const formsSaid = (kind: string, words: string): Forms =>
  kind === 'unit' ? BY_UNIT[words] : kind === 'route' || kind === 'site' ? BY_ROUTE.find(([about]) => about.test(words))?.[1] : undefined;

/** The medicine and the sentence together. Where they disagree nothing is known. */
export function narrow(forms: Forms, said: Forms): Forms {
  if (!forms || !said) return forms ?? said;
  const both = forms.filter((form) => said.includes(form));
  return both.length ? both : undefined;
}
