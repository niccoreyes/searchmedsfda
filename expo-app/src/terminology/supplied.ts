/**
 * What is only for other people's lists: a code system that comes with a question (`tx-resource`). The website's
 * service has this; the app has no use for it and can leave it out.
 */
import type { CodeSystem, CodeSystemConcept, CodeSystemConceptProperty } from 'fhir/r4';

/** The concepts of a tree as one list, each knowing its parents and children. */
export function flatten(about: CodeSystem): CodeSystemConcept[] {
  const concepts: CodeSystemConcept[] = [];
  const parents = new Map<string, Set<string>>();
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
      for (const property of own.property ?? []) if (property.code === 'parent' && property.valueCode) known.add(property.valueCode);
      if (children) add(children, one.code, depth + 1);
    }
  };
  add(about.concept ?? []);
  const children = new Map<string, string[]>();
  for (const [code, above] of parents) for (const parent of above) children.set(parent, [...(children.get(parent) ?? []), code]);
  return concepts.map((one) => {
    const property: CodeSystemConceptProperty[] = [
      ...(one.property ?? []).filter((each) => each.code !== 'parent' && each.code !== 'child'),
      ...[...parents.get(one.code)!].map((valueCode) => ({ code: 'parent', valueCode })),
      ...(children.get(one.code) ?? []).map((valueCode) => ({ code: 'child', valueCode })),
    ];
    return { ...one, ...(property.length && { property }) };
  });
}

export const isInactive = (concept: CodeSystemConcept) =>
  Boolean(concept.property?.some((one) => (one.code === 'inactive' && one.valueBoolean) || (one.code === 'status' && ['retired', 'inactive'].includes(one.valueCode ?? ''))));
export const isAbstract = (concept: CodeSystemConcept) =>
  Boolean(concept.property?.some((one) => (one.code === 'notSelectable' || one.code === 'abstract') && one.valueBoolean));
