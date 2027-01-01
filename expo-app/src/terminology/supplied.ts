/**
 * What is only for other people's lists: a code system that comes with a question (`tx-resource`). The website's
 * service has this; the app has no use for it and can leave it out.
 */
import type { CodeSystem, CodeSystemConcept, CodeSystemConceptProperty } from 'fhir/r4';

const STANDARD = 'http://hl7.org/fhir/concept-properties#';
const named = new WeakMap<CodeSystem, Map<string, Set<string>>>();
/** The codes under which a code system states one of the standard properties. Its own names may differ. */
function namesOf(about: CodeSystem, standard: string): Set<string> {
  let known = named.get(about);
  if (!known) named.set(about, (known = new Map()));
  let names = known.get(standard);
  if (!names) known.set(standard, (names = new Set([standard, ...(about.property ?? []).filter((one) => one.uri === `${STANDARD}${standard}`).map((one) => one.code)])));
  return names;
}

/** The concepts of a tree as one list, each knowing its parents and children. */
export function flatten(about: CodeSystem): CodeSystemConcept[] {
  const concepts: CodeSystemConcept[] = [];
  const parents = new Map<string, Set<string>>();
  const above = namesOf(about, 'parent');
  const below = namesOf(about, 'child');
  /** Parents said by the other end, as a `child` property. */
  const claimed: [child: string, parent: string][] = [];
  const add = (list: CodeSystemConcept[], parent?: string, depth = 0) => {
    for (const one of list) {
      if (depth > 20 || typeof one?.code !== 'string') throw new TypeError('The code system sent could not be read.');
      const { concept: children, ...own } = one;
      let known = parents.get(one.code);
      if (!known) {
        parents.set(one.code, (known = new Set()));
        concepts.push(own);
      }
      if (parent !== undefined) known.add(parent);
      for (const property of own.property ?? []) {
        if (!property.valueCode) continue;
        if (above.has(property.code)) known.add(property.valueCode);
        if (below.has(property.code)) claimed.push([property.valueCode, one.code]);
      }
      if (children) add(children, one.code, depth + 1);
    }
  };
  add(about.concept ?? []);
  for (const [child, parent] of claimed) parents.get(child)?.add(parent);
  const children = new Map<string, string[]>();
  for (const [code, over] of parents) {
    for (const parent of over) {
      const below = children.get(parent);
      if (below) below.push(code);
      else children.set(parent, [code]);
    }
  }
  return concepts.map((one) => {
    const property: CodeSystemConceptProperty[] = [
      ...(one.property ?? []).filter((each) => each.code !== 'parent' && each.code !== 'child'),
      ...[...parents.get(one.code)!].map((valueCode) => ({ code: 'parent', valueCode })),
      ...(children.get(one.code) ?? []).map((valueCode) => ({ code: 'child', valueCode })),
    ];
    return { ...one, ...(property.length && { property }) };
  });
}

const flagged = (concept: CodeSystemConcept, names: Set<string>) => Boolean(concept.property?.some((one) => names.has(one.code) && one.valueBoolean));
export function isInactive(about: CodeSystem, concept: CodeSystemConcept): boolean {
  const status = namesOf(about, 'status');
  return flagged(concept, namesOf(about, 'inactive')) || Boolean(concept.property?.some((one) => status.has(one.code) && ['retired', 'inactive'].includes(one.valueCode ?? '')));
}
export const isAbstract = (about: CodeSystem, concept: CodeSystemConcept) =>
  flagged(concept, namesOf(about, 'notSelectable')) || flagged(concept, new Set(['abstract']));

/**
 * What a filter on a standard property sees: a code may say it in other words, or only through another property.
 * Undefined for a property that is not a standard one.
 */
export function standardValues(about: CodeSystem, property: string): ((concept: CodeSystemConcept) => string[]) | undefined {
  const said = (concept: CodeSystemConcept, standard: string) => {
    const names = namesOf(about, standard);
    return concept.property?.find((one) => names.has(one.code));
  };
  const deprecated = (concept: CodeSystemConcept) => said(concept, 'status')?.valueCode === 'deprecated' || Boolean(said(concept, 'deprecated')?.valueBoolean);
  const inactive = (concept: CodeSystemConcept) => isInactive(about, concept);
  if (property === 'notSelectable') return (concept) => [said(concept, 'notSelectable')?.valueBoolean].filter((one) => one !== undefined).map(String);
  if (property === 'inactive') return (concept) => [String(inactive(concept))];
  if (property === 'deprecated') return (concept) => [String(deprecated(concept))];
  if (property === 'status') {
    return (concept) => {
      const status = said(concept, 'status')?.valueCode ?? (deprecated(concept) ? 'deprecated' : inactive(concept) ? 'inactive' : undefined);
      return status ? [status] : [];
    };
  }
  return undefined;
}
