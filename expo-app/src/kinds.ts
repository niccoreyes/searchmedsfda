import type { Drug } from './drugs/pack';
import { DEVICE_WORDS, USED_AS_MEDICINES, VACCINE_BRANDS } from './kinds.generated';
import type { PrescriptionItem } from './prescription';

/** What a line of the prescription asks for. Lab tests have their own lines. */
export type Kind = 'medicine' | 'vaccine' | 'device';
const TITLES: Record<Kind, string> = { medicine: 'Medicine', vaccine: 'Vaccine', device: 'Device' };
export const kindTitle = (kind: Kind) => TITLES[kind];

type Named = Pick<PrescriptionItem, 'reg' | 'generic' | 'brand'> & Partial<Pick<PrescriptionItem, 'strength' | 'form'>>;

const AS_MEDICINE = new Set(USED_AS_MEDICINES.split(' '));

/** How the FDA numbers devices, with the misspelt numbers of the list. VR-MD are those for animals. */
const DEVICE_NUMBER = /^(?:c?mdr|mcdr|cmrd|cmr|cdmr|cmdn|cdrrhr-cmdn|ivdr|idvr|ivd|ivr|dvr|rr|vr-md)(?![a-z])|^cmdnr/i;

/** Given for protection at once. They are medicines, whatever they protect from. */
const PASSIVE = /globulin|\bserum\b|\bsera\b|anti-?(?:serum|sera|toxin|venom|venin)|\b(?:ats|erig|hrig|hbig|tig)\b/i;
/** The stem of the names of mRNA vaccines, as in tozinameran, is -meran. */
const VACCINE = /\bvaccin(?:e|es|ation)\b|\btoxoids?\b|\b[a-z]{4,}meran\b|\b(?:bcg|mmrv?|tdap|dtap|pcv ?-?\d+|ppv ?-?\d+|ppsv ?-?\d+|flu shots?)\b|\bmeningococcal\b.*\bconjugate\b/i;
/** BCG against cancer of the bladder. */
const TREATMENT = /\bonco-?bcg\b|\bintravesical\b/i;
/** Named for the illness alone, as doctors write a vaccine: "hepa B", "flu shot", "tetanus booster". */
const ILLNESS = 'hep(?:a|atitis)?[ -]?(?:a|b)(?: ?(?:and|&|\\+|\\/) ?b)?|tetanus|anti-?tetanus|anti-?rabies|rabies|flu|influenza|pneumococcal|pneumonia|meningococcal|rotavirus|varicella|chicken ?pox|measles|rubella|mumps|polio(?:myelitis)?|typhoid(?: vi)?|cholera|hpv|papillomavirus|zoster|shingles|japanese encephalitis|je|dengue|yellow fever|covid(?:-?19)?|pertussis|diphtheria|rsv|hib|td|tt|dtp|dtwp|dpt|pcv|ppsv?|mr|menacwy|mcv4|men ?(?:b|acwy|c)|meningococcemia|pneumo ?23|rota|oral polio|papilloma ?virus|penta(?:valent)?|hexa(?:valent)?|[56][ -]in[ -]?(?:1|one)|b?opv|ipv';
const BESIDE = 'shots?|boosters?|pre-?exposure|post-?exposure|prophylaxis|day \\d+|dose|doses|primary|series|anti|human|adult|child|pedia(?:tric)?|quadrivalent|trivalent|#?\\d+(?:st|nd|rd|th)?|valent|conjugate|polysaccharide|acwy|annual|yearly|im|and';
/** Every word before it ends in a space, so that a long number is read in one way only. */
const VACCINE_ALONE = new RegExp(`^(?:(?:${BESIDE})[ -]+|anti)*(?:${ILLNESS})(?:[ ,/+-]+(?:${BESIDE}|${ILLNESS}))*$`, 'i');
/** What it is, wherever it stands and whatever else is said. */
const DEVICE = /\b(?:syringes?|needles?|lancets?|(?:test(?:ing)?|glucose|ketone|sugar) strips?|gluco(?:se )?met(?:er|re)s?|gauzes?|bandages?|catheters?|cannulas?|nebuli[sz]ers?|thermomet(?:er|re)s?|sphygmomanomet(?:er|re)s?|bp (?:monitor|apparatus|cuff)s?|wheelchairs?|crutch(?:es)?|canes?|walkers?|stockings?|(?:knee|ankle|back|wrist|neck|leg) (?:braces?|supports?)|braces?|splints?|(?:colostomy|urine|ostomy|drainage) bags?|diapers?|(?:face|surgical|oxygen|cpap|n95) masks?|gloves|spacers?|aerochambers?|spiromet(?:er|re)s?|oximet(?:er|re)s?|hearing aids?|condoms?|contact lens(?:es)?|eyeglasses|spectacles|(?:feeding|nasogastric|ng|drainage|endotracheal|tracheostomy|chest) tubes?|(?:infusion|iv|suction|dressing) sets?|underpads?|pessary ring|arm slings?|cervical collars?|(?:test|rapid|antigen|pregnancy|screening) (?:tests?|kits?)|micropore|leukoplast|medical tape|(?:first aid|emergency|wound management) kits?|(?:hospital|air) (?:beds?|mattress(?:es)?)|(?:peak flow|glucose|blood pressure|heart) (?:meters?|monitors?|sensors?)|cpap|insoles?|prosthes[ie]s)\b/i;
/** Supplies that are registered as a medicine because of what is in the box. */
const KIT = /\b(?:first aid|emergency|wound management) kit\b/i;
/** An amount or a form of a medicine, which a device does not have. */
const DOSED = /\d\s*(?:mg|mcg|µg|iu|units?|%)(?![a-z])|\bpre-?filled\b|\b[a-z]+(?:parin|parinux|grastim|mab|cept|poetin(?: alfa| beta)?|tide)\b|\b(?:tab(?:let)?s?|cap(?:sule)?s?|syrup|suspension|(?:eye|ear|oral|nasal) ?drops?|cream|ointment|lotion|suppositor(?:y|ies)|nebules?|ampoules?|vials?|inhalers?|solution for (?:injection|infusion|inhalation|nebulization))\b/i;
/** A supply with its own size: "insulin syringe 100 units". */
const DEVICE_FIRST = /^(?:(?:insulin|tuberculin|disposable|sterile|hypodermic|pen|spinal|foley|[\d.]+ ?(?:ml|cc)?) )?(?:syringes?|(?:pen )?needles?|catheters?|gauzes?|(?:test )?strips?)\b/i;
/** Dressings and strips stay devices with a medicine in them, unless they are only what the medicine is for. */
const WITH_MEDICINE = /(?<!\bfor (?:[a-z]+ )?)\b(?:dressings?|gauzes?|bandages?|test strips?)\b/i;
const PREPARATION = /\b(?:cream|ointment|lotion|solution|spray|powder|gel|tab(?:let)?s?|cap(?:sule)?s?)\b/i;
/** Products with a device's number that a patient uses like a medicine: tears, creams, suppositories. */
const USED_AS_MEDICINE = /\b(?:eye ?-?(?:gel )?(?:gel|drops?)|artificial tears|suppositor(?:y|ies)|(?:rectal|nasal) ointment|vaginal (?:gel|spray))\b|\b(?:relief|itch|h(?:a)?emorrhoid|procto|steroidal|\(cfa\)|sebclair|atoplife\(r\)) cream\b/i;
const NOT_ON_THE_BODY = /\blens(?:es)?\b|\bdressing\b|\btrypan\b/i;
/** The words of names, as `item-kinds/device-words.tsv` has them. */
const wordsOf = (text: string) =>
  (text.toLowerCase().normalize('NFKD').replace(/\((?:r|tm|c)\)/g, ' ').match(/[a-z][a-z-]*[a-z]/g) ?? []).map((word) => (word.length > 3 ? word.replace(/s$/, '') : word));

const devices = new Set(DEVICE_WORDS.split('|'));
const saysDevice = (text: string) => wordsOf(text).some((word, i, all) => devices.has(word) || (i > 0 && devices.has(`${all[i - 1]} ${word}`)));
const brands = new Map(VACCINE_BRANDS.split('|').map((one) => one.split(':') as [string, string]));
const LONGEST_BRAND = 4;
/** Letters in the name of a vaccine. A longer text is not matched word by word. */
const LONGEST_NAME = 70;
/** The vaccine code of a brand that is typed alone, or first. Empty for one without a code. */
export function vaccineBrand(text: string): string | undefined {
  const words = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
  for (let n = Math.min(LONGEST_BRAND, words.length); n; n--) {
    const code = brands.get(words.slice(0, n).join(' '));
    if (code !== undefined) return code;
  }
  return undefined;
}

/**
 * What the words and the number say. Doctors are never asked: the lists behind this were judged beforehand, see
 * `item-kinds/README.md`. What nothing speaks for is a medicine, supplements too.
 */
function read({ reg, generic, brand, strength = '', form = '' }: Named): Kind {
  const text = `${generic} ${brand}`.trim();
  if (KIT.test(text)) return 'device';
  if (DEVICE_NUMBER.test(reg.trim())) return AS_MEDICINE.has(reg.trim()) || (USED_AS_MEDICINE.test(text) && !NOT_ON_THE_BODY.test(text)) ? 'medicine' : 'device';
  if (PASSIVE.test(text) || TREATMENT.test(text)) return 'medicine';
  if (VACCINE.test(text)) return /\b(?:carriers?|refrigerators?|test|kits?)\b/i.test(text) ? 'device' : 'vaccine';
  // The list says of its own medicines what they are.
  if (reg.trim()) return 'medicine';
  const alone = generic.trim() || brand.trim();
  if ((alone.length <= LONGEST_NAME && VACCINE_ALONE.test(alone)) || vaccineBrand(generic) !== undefined || vaccineBrand(brand) !== undefined) return 'vaccine';
  if (WITH_MEDICINE.test(text) && !PREPARATION.test(text)) return 'device';
  if (DOSED.test(`${text} ${strength} ${form}`) && !(DEVICE_FIRST.test(text) && !/pre-?filled/i.test(text))) return 'medicine';
  return DEVICE.test(text) || saysDevice(text) ? 'device' : 'medicine';
}

/** The same words always give the same kind. What the list says of its own product comes before it. */
export const kindOf = (item: Named & { kind?: Kind }): Kind => item.kind ?? read(item);

/** What the list itself says of a product: devices have a class of their own, vaccines a category or a name. The category counts what goes with a vaccine for animals too. */
export function kindInList(drug: Pick<Drug, 'reg' | 'generic' | 'brand' | 'classification' | 'category'>): Kind {
  const kind = read(drug);
  if (/medical ?device/i.test(drug.classification) && !DEVICE_NUMBER.test(drug.reg.trim())) return 'device';
  return kind === 'medicine' && !/^v/i.test(drug.reg) && /\bvaccines?\b/i.test(drug.category) && !PASSIVE.test(drug.generic) && !TREATMENT.test(`${drug.brand} ${drug.generic}`) ? 'vaccine' : kind;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** "2 medicines, 1 vaccine", leaving out what there is none of. */
export const countKinds = (items: (Named & { kind?: Kind })[]): string[] =>
  (['medicine', 'vaccine', 'device'] as const).flatMap((value) => {
    const n = items.filter((item) => kindOf(item) === value).length;
    return n ? [count(n, value)] : [];
  });
