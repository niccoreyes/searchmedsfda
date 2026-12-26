/** Names doctors type that the FDA list writes another way. What is found under both names is shown together. */

/** The typed name, and how the list writes it. Lower case. A name with a space is looked for as it stands. */
export const OTHER_NAMES: Record<string, readonly string[]> = {
  // Short forms.
  apap: ['paracetamol'],
  asa: ['aspirin'],
  caco3: ['calcium carbonate'],
  coamox: ['co-amoxiclav'],
  coamoxiclav: ['co-amoxiclav'],
  cotri: ['cotrimoxazole', 'co-trimoxazole'],
  feso4: ['ferrous sulfate'],
  hctz: ['hydrochlorothiazide'],
  hnbb: ['hyoscine-n-butylbromide', 'hyoscine n-butylbromide', 'hyoscine butylbromide'],
  inh: ['isoniazid'],
  isdn: ['isosorbide dinitrate'],
  ismn: ['isosorbide mononitrate', 'isosorbide-5-mononitrate'],
  kcl: ['potassium chloride'],
  mgso4: ['magnesium sulfate'],
  mtx: ['methotrexate'],
  nac: ['acetylcysteine'],
  nahco3: ['sodium bicarbonate'],
  ntg: ['nitroglycerin'],
  pcm: ['paracetamol'],
  ptu: ['propylthiouracil'],
  'tmp-smx': ['cotrimoxazole', 'co-trimoxazole'],
  udca: ['ursodeoxycholic'],

  // Names used in other countries.
  acetaminophen: ['paracetamol'],
  acetylsalicylic: ['aspirin'],
  adrenaline: ['epinephrine'],
  albuterol: ['salbutamol'],
  glyburide: ['glibenclamide'],
  'glyceryl trinitrate': ['nitroglycerin'],
  frusemide: ['furosemide'],
  lignocaine: ['lidocaine'],
  meperidine: ['pethidine'],
  mesalamine: ['mesalazine'],
  noradrenaline: ['norepinephrine'],
  phytonadione: ['phytomenadione'],
  rifampin: ['rifampicin'],
  scopolamine: ['hyoscine'],
  succinylcholine: ['suxamethonium'],
  thyroxine: ['levothyroxine'],
  'l-thyroxine': ['levothyroxine'],
  ursodiol: ['ursodeoxycholic'],

  // Other spellings. The list has some of these both ways.
  aciclovir: ['acyclovir'],
  acyclovir: ['aciclovir'],
  amoxycillin: ['amoxicillin'],
  beclometasone: ['beclomethasone'],
  beclomethasone: ['beclometasone'],
  carbocysteine: ['carbocisteine'],
  cefalexin: ['cephalexin'],
  cephalexin: ['cefalexin'],
  cefradine: ['cephradine'],
  cephradine: ['cefradine'],
  chlorphenamine: ['chlorpheniramine'],
  chlorpheniramine: ['chlorphenamine'],
  cholecalciferol: ['colecalciferol'],
  colecalciferol: ['cholecalciferol'],
  ciclosporin: ['cyclosporin'],
  cyclosporin: ['ciclosporin'],
  cyclosporine: ['ciclosporin'],
  clomiphene: ['clomifene'],
  cotrimoxazole: ['co-trimoxazole'],
  'co-trimoxazole': ['cotrimoxazole'],
  guaiphenesin: ['guaifenesin'],
  indometacin: ['indomethacin'],
  indomethacin: ['indometacin'],
  phenobarbitone: ['phenobarbital'],
  simethicone: ['simeticone'],
  simeticone: ['simethicone'],
  valacyclovir: ['valaciclovir'],
  valaciclovir: ['valacyclovir'],
};

/** Two ingredients that the list writes as one name. */
const PAIRS: [RegExp, RegExp, readonly string[]][] = [
  [/^amox/, /^clav/, ['co-amoxiclav']],
  [/^(tmp|trimeth)/, /^(smx|sul(f|ph)ameth)/, ['cotrimoxazole', 'co-trimoxazole']],
];

/** Said with clavulanic acid and potassium clavulanate, and not in the one name. */
const WITH_PAIR = /^(acid|potassium)$/;

/** For names still being typed. Shorter beginnings are those of too many names. */
const LONG_ENOUGH = 6;

/** For each term, the other names that count as finding it. */
export function otherNamesOf(terms: readonly string[]): (readonly string[])[] {
  const has = (name: RegExp) => terms.some((term) => name.test(term));
  const pair = PAIRS.find(([one, two]) => has(one) && has(two));
  // Each word of "glyceryl trinitrate" is found by the one name for both.
  const phrase = Object.keys(OTHER_NAMES).find((name) => name.includes(' ') && name.split(' ').every((word) => terms.includes(word)));
  return terms.map((term) => {
    if (phrase?.split(' ').includes(term)) return OTHER_NAMES[phrase]!;
    const other = Object.hasOwn(OTHER_NAMES, term) ? OTHER_NAMES[term]! : begun(term);
    return pair && [pair[0], pair[1], WITH_PAIR].some((name) => name.test(term)) ? [...other, ...pair[2]] : other;
  });
}

function begun(term: string): readonly string[] {
  if (term.length < LONG_ENOUGH) return [];
  const names = Object.keys(OTHER_NAMES).filter((name) => name.startsWith(term));
  // "Cyclospori" begins two names of the same medicine.
  const meant = new Set(names.map((name) => OTHER_NAMES[name]!.join()));
  return meant.size === 1 ? OTHER_NAMES[names[0]!]! : [];
}

/** The list's name for one that was said. Short forms sound too much like other words, except for this one. */
export function spokenName(said: string): string {
  const [listed, ...more] = (said.length > 5 || said === 'hctz') && Object.hasOwn(OTHER_NAMES, said) ? OTHER_NAMES[said]! : [];
  // A name that the list has both ways is heard as it was said.
  return listed && !more.length && !OTHER_NAMES[listed] ? listed : said;
}
