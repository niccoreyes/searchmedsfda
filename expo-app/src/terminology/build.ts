/** Puts the cleaned list into the table the service reads. */
import type { Drug } from '../drugs/pack';
import { CVX_VERSION } from '../fhir/cvx';
import { cleanProducts, combinationsBy, displayOf, genericCode, genericKey, ingredientsOf, sameOf, type Code, type Correction, type Ingredient, type Product, type RxNorm } from './clean';
import { pack, type Generic, type Table } from './table';

/** Counts the ways of cleaning. It goes up with every change of the data that is not a new list of the FDA. */
export const REVISION = 2;

export interface Sources {
  /** As 2026.12.10.0810. */
  listVersion: string;
  drugs: Iterable<Drug>;
  corrections: Correction[];
  rxnorm: RxNorm;
  /** Preserve the existing evidence used for registry text repairs. */
  forNameRepairs?: RxNorm;
  shorthand: { generic: string; also: string; broader: string }[];
  same: { name: string; same: string }[];
  /** Products as an earlier list had them, and generics of an earlier version. Old records keep pointing to them. */
  retired: Drug[];
  retiredGenerics: Code[];
}

export function buildTable({ listVersion, drugs, corrections, rxnorm, forNameRepairs = rxnorm, shorthand, same: sameRows, retired, retiredGenerics }: Sources): Table {
  const date = listVersion.split('.').slice(0, 3).join('-');
  const same = sameOf(sameRows);
  const products = cleanProducts(drugs, corrections, rxnorm, date, same, retired, forNameRepairs);
  const concepts: Record<string, string> = {};
  const together = combinationsBy(rxnorm);
  const generics = new Map<string, Generic>();
  const refer = (one: Ingredient) => {
    const id = one.own ? `own:${one.code}` : one.code;
    concepts[id] ??= one.display;
    // An ingredient that is only found in combinations is a generic too.
    if (one.own && !generics.has(one.code)) generics.set(one.code, { code: one.code, display: one.display });
    return id;
  };
  for (const { genericCode: code, kind } of products) {
    if (!code || generics.get(code.code)?.ingredients) continue;
    const found = kind === 'medicine' ? ingredientsOf(code.display, rxnorm, together, same) : undefined;
    const generic: Generic = { ...code, ...(found && { ingredients: found.ingredients.map(refer) }) };
    if (found?.whole) {
      concepts[found.whole.code] = found.whole.display;
      Object.assign(generic, { rxnorm: found.whole.code, exact: found.exact });
    }
    generics.set(code.code, generic);
  }
  for (const [id] of Object.entries(concepts)) if (id.startsWith('own:')) concepts[id] = generics.get(id.slice(4))!.display;
  // The name RxNorm has is one more to find it by, as acetaminophen for paracetamol.
  for (const generic of generics.values()) {
    const other = generic.rxnorm && concepts[generic.rxnorm]!;
    if (other && genericKey(other) !== genericKey(generic.display)) generic.also = [other];
  }
  for (const { generic, also, broader } of shorthand) {
    const code = genericCode(genericKey(generic));
    const known = generics.get(code);
    // One without products is kept only where others are narrower, as epoetin of which the kind is not stated.
    if (!known && !shorthand.some((one) => one.broader === generic)) continue;
    const entry: Generic = known ?? { code, display: generic[0]!.toUpperCase() + generic.slice(1) };
    const names = new Map([...(entry.also ?? []), ...also.split(';').map((one) => one.trim())].filter(Boolean).map((one) => [one.toLowerCase(), one]));
    names.delete(entry.display.toLowerCase());
    entry.also = [...names.values()];
    if (broader) entry.parent = genericCode(genericKey(broader));
    generics.set(code, entry);
  }
  for (const one of retiredGenerics) if (!generics.has(one.code)) generics.set(one.code, { code: one.code, display: one.display, inactive: true });
  // What only products have that left the list is not in use, unless something in use refers to it.
  const used = new Set(products.filter((one) => !one.issues?.includes('withdrawn')).flatMap((one) => [one.genericCode?.code, ...(one.ingredients ?? []).filter((part) => part.own).map((part) => part.code)]));
  for (const code of used) {
    const { parent, ingredients = [] } = generics.get(code ?? '') ?? {};
    if (parent) used.add(parent);
    for (const id of ingredients) if (id.startsWith('own:')) used.add(id.slice(4));
  }
  for (const one of generics.values()) if (!used.has(one.code)) one.inactive = true;
  const row = (product: Product) => ({
    code: product.code,
    display: displayOf(product),
    kind: product.kind,
    species: product.species,
    inactive: product.inactive,
    generic: product.generic,
    genericCode: product.genericCode?.code,
    genericDisplay: product.genericCode?.display,
    ingredients: product.ingredients?.map(refer),
    rxnorm: product.rxnorm?.code,
    cvx: product.cvx,
    brand: product.brand,
    strength: product.strength,
    amount: product.amount,
    form: product.form,
    classification: product.classification,
    category: product.category,
    manufacturer: product.manufacturer,
    expires: product.expires,
    issues: product.issues,
    fdaGeneric: product.fda.generic,
    fdaBrand: product.fda.brand,
    fdaStrength: product.fda.strength,
    fdaForm: product.fda.form,
    fdaClassification: product.fda.classification,
  });
  const rows = products.map(row);
  return {
    version: `${listVersion}-r${REVISION}`,
    date,
    rxnorm: rxnorm.version,
    cvx: CVX_VERSION,
    count: rows.length,
    columns: pack(rows),
    generics: [...generics.values()].sort((a, b) => (a.code < b.code ? -1 : 1)),
    concepts,
  };
}
