import { kindOf, vaccineBrand } from '../kinds';
import type { PrescriptionItem } from '../prescription';

/** Codes for vaccines of the CDC, United States. Names as in its table, read on 29 December 2026. */
export const CVX = 'http://hl7.org/fhir/sid/cvx';

const NAMES = {
  '01': 'DTP', '03': 'MMR', '04': 'M/R', '05': 'measles', '06': 'rubella', '07': 'mumps', '10': 'IPV', '17': 'Hib, unspecified formulation', '19': 'BCG', '21': 'varicella',
  '26': 'cholera, unspecified formulation', '33': 'pneumococcal polysaccharide PPV23', '45': 'Hep B, unspecified formulation', '62': 'HPV, quadrivalent', '85': 'Hep A, unspecified formulation',
  '88': 'influenza, unspecified formulation', '89': 'polio, unspecified formulation', '90': 'rabies, unspecified formulation', '91': 'typhoid, unspecified formulation', '94': 'MMRV',
  '101': 'typhoid, ViCPs', '104': 'Hep A-Hep B', '107': 'DTaP, unspecified formulation', '108': 'meningococcal ACWY, unspecified formulation', '109': 'pneumococcal, unspecified formulation',
  '112': 'tetanus toxoid, unspecified formulation', '115': 'Tdap', '118': 'HPV, bivalent', '121': 'zoster live', '122': 'rotavirus, unspecified formulation', '129': 'Japanese Encephalitis, unspecified formulation',
  '130': 'DTaP-IPV', '133': 'Pneumococcal conjugate PCV 13', '137': 'HPV, unspecified formulation', '139': 'Td(adult) unspecified formulation', '147': 'meningococcal MCV4, unspecified formulation',
  '152': 'Pneumococcal Conjugate, unspecified formulation', '164': 'meningococcal B, unspecified', '165': 'HPV9', '167': 'meningococcal, unknown serogroups', '170': 'DTAP/IPV/HIB - non-US', '177': 'PCV10',
  '178': 'OPV bivalent', '182': 'OPV, Unspecified', '184': 'Yellow fever, unspecified', '187': 'zoster recombinant', '188': 'zoster, unspecified formulation', '190': 'Typhoid conjugate vaccine (TCV)',
  '194': 'Influenza, Southern Hemisphere', '198': 'DTP-hepB-Hib Pentavalent Non-US', '213': 'SARS-COV-2 (COVID-19) vaccine, UNSPECIFIED',
  '215': 'Pneumococcal conjugate PCV15, polysaccharide CRM197 conjugate, adjuvant, PF', '216': 'Pneumococcal conjugate PCV20, polysaccharide CRM197 conjugate, adjuvant, PF',
  '314': 'Respiratory syncytial virus (RSV) vaccine, unspecified', '330': 'Dengue fever, unspecified',
} as const;
type Code = keyof typeof NAMES;

/** What a vaccine protects from, by the words that name it. */
const AGAINST: [string, RegExp][] = [
  ['diphtheria', /diphtheria|\bdt(?:[aw]?p)?\b|\bdpt\b|\btd(?:ap)?\b/], ['tetanus', /tetanus|\bdt(?:[aw]?p)?\b|\bdpt\b|\btd(?:ap)?\b|\btt\b/], ['pertussis', /pertussis|\bdt[aw]?p\b|\bdpt\b|\btdap\b/],
  ['hepatitis A', /\bhep(?:a|atitis)?[ -]a\b/], ['hepatitis A or any', /\bhepa\b(?! ?-?[ab]\b)/],
  ['hepatitis B', /\bhep(?:a|atitis)?[ -]?b\b|\bhep(?:a|atitis)?[ -]?a ?(?:and|&|\+|\/) ?b\b/], ['Hib', /ha?emophil|\bhib\b/], ['polio', /polio|\b(?:ipv|b?opv)\b/],
  ['measles', /measles|\bmm?rv?\b/], ['mumps', /mumps|\bmmrv?\b/], ['rubella', /rubella|\bmm?rv?\b/], ['varicella', /varicella|chicken ?pox|\bmmrv\b/], ['zoster', /zoster|shingles/],
  ['HPV', /papillomav|\bhpv/], ['rotavirus', /rotavirus/], ['influenza', /\bflu\b|influenza(?!e| b\b| type| virus type b)/], ['Japanese encephalitis', /japanese encephalitis/], ['rabies', /rabies/],
  ['typhoid', /typhoid/], ['cholera', /cholera/], ['meningococcal', /meningococc/], ['pneumococcal', /pneumococc|\bpcv|\bpps?v ?-?\d/], ['RSV', /respiratory syncytial|\brsv\b/],
  ['COVID-19', /covid|sars-?cov|[a-z]{4,}meran\b/], ['yellow fever', /yellow fever/], ['dengue', /dengue/], ['BCG', /calmette|\bbcg\b/],
];
const ANIMAL = /\(vet|avian|canine|feline|poultry|swine|porcine|bovine|fowl|newcastle|leptospira|distemper/i;

/**
 * The code of a vaccine, where the words settle it. The one for an unspecified formulation is taken unless they name
 * another. A combination has the code of that combination or none, never that of one of its parts.
 */
export function cvxOf(item: Pick<PrescriptionItem, 'reg' | 'generic' | 'brand' | 'kind'>): { code: string; display: string } | undefined {
  if (kindOf(item) !== 'vaccine' || ANIMAL.test(item.generic) || /^v(?:r|bpr)/i.test(item.reg)) return undefined;
  const text = `${item.generic} ${item.brand}`.toLowerCase().replace(/\s+/g, ' ');
  const named = (words: string) => new Set(AGAINST.filter(([, pattern]) => pattern.test(words)).map(([name]) => name));
  // A brand by itself, such as Gardasil 9.
  const brand = named(text).size ? undefined : ((vaccineBrand(item.generic) || vaccineBrand(item.brand)) as Code | undefined);
  if (brand) return { code: brand, display: NAMES[brand] };
  const parts = named(item.generic.trim() ? item.generic.toLowerCase() : text);
  // A brand of another vaccine than the generic name says is a mistake in the list.
  if ([...named(item.brand.toLowerCase().replace(/vaxigrip/, 'influenza'))].some((one) => one !== 'hepatitis A or any' && !parts.has(one))) return undefined;
  // Something beside it that is not known here may be another part.
  if (item.generic.toLowerCase().split(/[+&]/).some((one, _, all) => all.length > 1 && /[a-z]{3}/.test(one) && !named(one).size)) return undefined;
  // These carry the toxoid of another one, which is not what they protect from.
  if (['meningococcal', 'pneumococcal', 'typhoid'].some((one) => parts.has(one)) && /conjugate/.test(text)) ['diphtheria', 'tetanus'].forEach((one) => parts.delete(one));
  const code = codeFor([...parts].join(' + '), text);
  return code && { code, display: NAMES[code] };
}

function codeFor(parts: string, text: string): Code | undefined {
  const valent = /(\d+) ?-? ?valent|\bp(?:cv|ps?v) ?-?(\d+)|pneumovax (\d+)/.exec(text);
  const many = valent && (valent[1] ?? valent[2] ?? valent[3]);
  switch (parts) {
    case 'BCG': return '19';
    case 'cholera': return '26';
    case 'COVID-19': return '213';
    case 'dengue': return '330';
    case 'diphtheria + tetanus': return /\btd\b/.test(text) ? '139' : undefined;
    // For adults and for children they differ, and the generic name does not say which.
    case 'diphtheria + tetanus + pertussis': return /tdap|boostrix|adacel/.test(text) ? '115' : /dtap/.test(text) ? '107' : /acellular/.test(text) ? undefined : '01';
    case 'diphtheria + tetanus + pertussis + polio': return /acellular|dtap/.test(text) ? '130' : undefined;
    case 'diphtheria + tetanus + pertussis + Hib + polio': return /acellular|dtap/.test(text) ? '170' : undefined;
    case 'diphtheria + tetanus + pertussis + hepatitis B + Hib': return /acellular|dtap/.test(text) ? undefined : '198';
    case 'hepatitis A': return '85';
    case 'hepatitis A + hepatitis B': return '104';
    case 'hepatitis B': return '45';
    case 'Hib': return '17';
    case 'HPV': return many === '9' ? '165' : /\b6, ?11, ?16/.test(text) ? '62' : /16(?:,| and) ?18/.test(text) ? '118' : '137';
    case 'influenza': return /southern hemisphere/.test(text) ? '194' : '88';
    case 'Japanese encephalitis': return '129';
    case 'measles': return '05';
    case 'measles + mumps + rubella': return '03';
    case 'measles + mumps + rubella + varicella': return '94';
    case 'measles + rubella': return '04';
    case 'meningococcal': {
      const [b, others] = [/\bgroups? b\b|\bmen ?b\b/.test(text), /\ba, ?c,.*\by\b|acwy/.test(text)];
      return b ? (others ? undefined : '164') : !others ? '167' : /conjugate/.test(text) ? '147' : '108';
    }
    case 'mumps': return '07';
    case 'pneumococcal':
      if (/conjugate|\bpcv/.test(text)) return ({ 10: '177', 13: '133', 15: '215', 20: '216' } as Record<string, Code>)[many ?? ''] ?? (many ? undefined : '152');
      return many === '23' ? '33' : '109';
    case 'polio': return /\boral\b|\bb?opv\b/.test(text) ? (/types? 1 and 3/.test(text) ? '178' : '182') : /inactivated|\bipv\b/.test(text) ? '10' : '89';
    case 'rabies': return '90';
    case 'rotavirus': return '122';
    case 'RSV': return '314';
    case 'rubella': return '06';
    case 'tetanus': return '112';
    case 'typhoid': return /conjugate/.test(text) ? '190' : /\bvi\b/.test(text) ? '101' : '91';
    case 'varicella': return '21';
    case 'yellow fever': return '184';
    case 'zoster': return /recombinant/.test(text) ? '187' : /\blive\b/.test(text) ? '121' : '188';
    default: return undefined;
  }
}
