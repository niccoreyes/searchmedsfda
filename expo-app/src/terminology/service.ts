/**
 * A read-only FHIR R4 terminology service over the cleaned list. It answers as the specification says, and where that leaves
 * a choice, as Ontoserver and the public server of HL7 do. It keeps nothing of what is asked.
 */
import type { Bundle, BundleEntry, CapabilityStatement, CodeSystem, CodeSystemConcept, CodeSystemConceptProperty, Coding, ConceptMap, OperationOutcome, OperationOutcomeIssue, Parameters, ParametersParameter, Resource, TerminologyCapabilities, ValueSet, ValueSetComposeInclude, ValueSetExpansionContains } from 'fhir/r4';

import type { Code } from './clean';
import { BASE, CVX, DRUG_SYSTEM, GENERIC_PROPERTIES, genericConcept, genericSystem, GENERIC_SYSTEM, kindSystem, maps, PRODUCT_PROPERTIES, productConcept, productSystem, RXNORM, valueSets, type Mapping } from './systems';
import { compile } from './pattern';
import { flatten, isAbstract, isInactive, standardValues } from './supplied';
import { cell, type Table } from './table';

export interface Asked {
  method: string;
  /** After the base, as `/CodeSystem/$lookup`. */
  path: string;
  query: URLSearchParams;
  body?: unknown;
}
export interface Answer {
  status: number;
  body?: Resource;
}

/** Codes in one answer. More are got page by page. */
export const LARGEST_PAGE = 1000;
const LARGEST_BATCH = 100;
/** What one request may take, a batch as a whole: about one for each time a product is looked at. It is a second or two. */
const MOST_WORK = 40_000_000;
/** A concept that is written out takes about as much as looking at this many. */
const WRITTEN = 100;
const MOST_PARAMETERS = 1000;
/** Longer texts to look for are cut. */
const LONGEST_FILTER = 200;
const ISSUE = 'http://hl7.org/fhir/tools/CodeSystem/tx-issue-type';

class Refusal extends Error {
  readonly status: number;
  readonly issue: OperationOutcomeIssue;
  constructor(status: number, code: OperationOutcomeIssue['code'], text: string, kind?: string) {
    super(text);
    this.status = status;
    this.issue = { severity: 'error', code, details: { ...(kind && { coding: [{ system: ISSUE, code: kind }] }), text }, diagnostics: text };
  }
}
const invalid = (text: string) => new Refusal(400, 'invalid', text, 'invalid-data');
const absent = (text: string) => new Refusal(404, 'not-found', text, 'not-found');
const outcome = (...issue: OperationOutcomeIssue[]): OperationOutcome => ({ resourceType: 'OperationOutcome', issue });

type Value = string | boolean | number | Coding | Resource | { coding?: Coding[] };
/** What an operation was given, from the address or from a Parameters resource. */
class Given {
  private readonly all = new Map<string, Value[]>();
  constructor({ query, body }: Asked) {
    for (const [name, value] of query) if (!['_format', '_pretty'].includes(name)) this.add(name, value);
    if (body === undefined) return;
    const { resourceType, parameter } = (body ?? {}) as Parameters;
    if (resourceType !== 'Parameters' || (parameter && !Array.isArray(parameter))) throw invalid('The body has to be a Parameters resource.');
    for (const one of parameter ?? []) {
      const [, value] = Object.entries(one ?? {}).find(([key]) => /^value|^resource$/.test(key)) ?? [];
      if (typeof one?.name === 'string' && value !== undefined) this.add(one.name, value as Value);
    }
  }
  private given = 0;
  private add(name: string, value: Value) {
    if (++this.given > MOST_PARAMETERS) throw new Refusal(422, 'too-costly', `At most ${MOST_PARAMETERS} parameters can be sent.`, 'too-costly');
    const values = this.all.get(name);
    if (values) values.push(value);
    else this.all.set(name, [value]);
  }
  has = (name: string) => this.all.has(name);
  resources = (name: string): Resource[] => (this.all.get(name) ?? []).filter((value): value is Resource => typeof value === 'object' && 'resourceType' in value);
  /** Empty texts count as not given, as the specification has it. */
  text(name: string): string | undefined {
    const [value] = this.all.get(name) ?? [];
    if (value === undefined || value === '') return undefined;
    if (typeof value === 'object') throw invalid(`${name} has to be a text.`);
    return String(value);
  }
  texts = (name: string): string[] => (this.all.get(name) ?? []).filter((value) => typeof value !== 'object').map(String);
  flag(name: string): boolean {
    const value = this.text(name);
    if (value !== undefined && value !== 'true' && value !== 'false') throw invalid(`${name} has to be true or false.`);
    return value === 'true';
  }
  count(name: string): number | undefined {
    const value = this.text(name);
    if (value === undefined) return undefined;
    if (!/^\d{1,9}$/.test(value)) throw new Refusal(400, 'invalid', `Invalid value for ${name}`, 'invalid-data');
    return Number(value);
  }
  object<T>(name: string): T | undefined {
    const [value] = this.all.get(name) ?? [];
    if (value === undefined) return undefined;
    if (typeof value !== 'object' || !value) throw invalid(`${name} has to be sent as an object, with POST.`);
    return value as T;
  }
}

/** Letters and numbers, without accents. "2.5" stays whole. */
const wordsIn = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').match(/\d+(?:[.,]\d+)*|[\p{L}]+/gu) ?? [];

/** One code system, by the place of its concepts. */
interface System {
  url: string;
  about: CodeSystem;
  size: number;
  concept: (at: number) => CodeSystemConcept;
  code: (at: number) => string;
  display: (at: number) => string;
  inactive: (at: number) => boolean;
  /** Undefined when there is no such code. */
  find: (code: string) => number | undefined;
  /** The words of each concept, each after a space. */
  words: () => string[];
  /** Whether each concept has one of the values. A Coding has several, see `ways`. */
  having: (property: string, wanted: (value: string) => boolean) => ((at: number) => boolean) | undefined;
  /** The concepts directly above one. A concept may have several. */
  parents: (at: number) => number[];
  /** It came with the question. */
  supplied?: boolean;
}

const valueOf = (property: CodeSystemConceptProperty): string => {
  const [, value] = Object.entries(property).find(([key]) => key.startsWith('value')) ?? [];
  return typeof value === 'object' ? (value as Coding).code! : String(value);
};

function small(about: CodeSystem, concepts: CodeSystemConcept[], properties: string[], key = (code: string) => code): System {
  const places = new Map(concepts.map((one, at) => [key(one.code), at]));
  let words: string[] | undefined;
  const parents = (at: number) => (concepts[at]!.property ?? []).flatMap((one) => (one.code === 'parent' && places.has(key(one.valueCode ?? '')) ? [places.get(key(one.valueCode!))!] : []));
  return {
    url: about.url!,
    about,
    size: concepts.length,
    concept: (at) => concepts[at]!,
    code: (at) => concepts[at]!.code,
    display: (at) => concepts[at]!.display!,
    inactive: (at) => Boolean(concepts[at]!.property?.some((one) => one.code === 'inactive' && one.valueBoolean)),
    find: (code) => places.get(key(code)),
    words: () => (words ??= concepts.map((one) => ` ${wordsIn([one.display, one.code, ...(one.designation ?? []).map((also) => also.value)].join(' ')).join(' ')}`)),
    having: (property, wanted) =>
      properties.includes(property)
        ? (at) => Boolean(concepts[at]!.property?.some((one) => one.code === property && (one.valueCoding ? ways(one.valueCoding.system!, one.valueCoding.code!) : [valueOf(one)]).some(wanted)))
        : undefined,
    parents,
  };
}

/** A Coding may be named by its code alone, as Ontoserver allows, or with its system. */
const ways = (system: string, code: string) => [code, `${system}|${code}`, `${system}#${code}`];

/** Where a property of a product is in the table, and how its value reads. */
const COLUMN: Record<string, [column: string, read?: (value: any) => string[]]> = {
  inactive: ['inactive'],
  kind: ['kind'],
  species: ['species'],
  genericName: ['generic'],
  generic: ['genericCode', (value) => ways(GENERIC_SYSTEM, value)],
  ingredient: ['ingredients', (value: string[]) => value.flatMap((id) => (id.startsWith('own:') ? ways(GENERIC_SYSTEM, id.slice(4)) : ways(RXNORM, id)))],
  vaccine: ['cvx', (value: Code) => ways(CVX, value.code)],
  brandName: ['brand'],
  dosageStrength: ['strength'],
  strengthValue: ['amount', (value) => [String(value.value)]],
  strengthUnit: ['amount', (value) => [value.unit]],
  strengthPerValue: ['amount', (value) => (value.perValue === undefined ? [] : [String(value.perValue)])],
  strengthPerUnit: ['amount', (value) => (value.perUnit === undefined ? [] : [value.perUnit])],
  dosageForm: ['form'],
  classification: ['classification'],
  pharmacologicCategory: ['category'],
  manufacturer: ['manufacturer'],
  expiryDate: ['expires'],
  note: ['issues', (value) => value],
  fdaGenericName: ['fdaGeneric'],
  fdaBrandName: ['fdaBrand'],
  fdaDosageStrength: ['fdaStrength'],
  fdaDosageForm: ['fdaForm'],
  fdaClassification: ['fdaClassification'],
};

/** A code system that came with a question. */
function suppliedSystem(about: CodeSystem): System {
  const language = about.language;
  const concepts = flatten(about).map((one) => (language && one.designation ? { ...one, designation: one.designation.map((also) => ({ language, ...also })) } : one));
  const made = small(about, concepts, [...(about.property ?? []).map((one) => one.code), 'parent', 'child'], about.caseSensitive === false ? (code) => code.toLowerCase() : undefined);
  return {
    ...made,
    supplied: true,
    having(property, wanted) {
      const values = standardValues(about, property);
      return values ? (at) => values(concepts[at]!).some(wanted) : made.having(property, wanted);
    },
    display: (at) => concepts[at]!.display ?? '',
    inactive: (at) => isInactive(about, concepts[at]!),
  };
}

function products(table: Table): System {
  let places: Map<string, number> | undefined;
  let words: string[] | undefined;
  const code = (at: number) => cell<string>(table, 'code', at)!;
  const also = () => new Map(table.generics.filter((one) => one.also).map((one) => [one.code, one.also!.join(' ')]));
  return {
    url: DRUG_SYSTEM,
    about: productSystem(table),
    size: table.count,
    concept: (at) => productConcept(table, at),
    code,
    display: (at) => cell<string>(table, 'display', at)!,
    inactive: (at) => cell<boolean>(table, 'inactive', at)!,
    find(wanted) {
      if (!places) {
        places = new Map();
        for (let at = 0; at < table.count; at++) places.set(code(at).toLowerCase(), at);
      }
      return places.get(wanted.toLowerCase());
    },
    words() {
      if (!words) {
        const other = also();
        words = Array.from({ length: table.count }, (_, at) => ` ${wordsIn(`${cell(table, 'display', at)} ${code(at)} ${other.get(cell<string>(table, 'genericCode', at) ?? '') ?? ''}`).join(' ')}`);
      }
      return words;
    },
    having(property, wanted) {
      const known = COLUMN[property];
      if (!known) return undefined;
      const [name, read = (value: unknown) => [String(value)]] = known;
      const column = table.columns[name];
      if (!column) return () => false;
      // Each distinct value is judged once.
      const good = column.values.map((value) => read(value).some(wanted));
      return (at) => Boolean(good[column.at[at]! - 1]);
    },
    parents: () => [],
  };
}

const NOTED: Record<string, string> = {
  withdrawn: 'is not in the registry any more',
};

/** How deep a body may be nested. */
const DEEPEST = 100;

export function service(table: Table) {
  const generics = table.generics.map((one) => genericConcept(table, one));
  const kinds = kindSystem();
  const systems = [products(table), small(genericSystem(table), generics, Object.keys(GENERIC_PROPERTIES)), small(kinds, kinds.concept!, [])];
  const sets = valueSets(table);
  const mappings = maps(table);
  const byGeneric = new Map(table.generics.map((one) => [one.code, one]));
  /** Too large to send whole. They are read without their content, and asked about through the operations. */
  const LARGE = new Set(['ph-fda', 'ph-generic', 'ph-fda-to-rxnorm']);

  /** What one request brought along (`tx-resource`). It counts for that request alone, and before what is here. */
  let extra: { systems: System[]; sets: ValueSet[] } = { systems: [], sets: [] };
  const newest = <T,>(found: T[], versionOf: (one: T) => string | undefined): T | undefined =>
    found.sort((a, b) => (versionOf(b) ?? '').localeCompare(versionOf(a) ?? '', undefined, { numeric: true }))[0];
  function bring(resources: Resource[]) {
    if (!resources.length) return;
    const sent = resources.flatMap((one) => (one.resourceType === 'CodeSystem' ? [one as CodeSystem] : []));
    extra = {
      systems: sent.filter((one) => typeof one.url === 'string' && one.content !== 'supplement' && one.content !== 'not-present').map(suppliedSystem),
      sets: resources.flatMap((one) => (one.resourceType === 'ValueSet' ? [one as ValueSet] : [])),
    };
    spend(extra.systems.reduce((sum, one) => sum + one.size, 0));
  }

  /** A wanted version may leave parts open, as `1.0.x`. */
  const sameVersion = (wanted: string | undefined, own: string | undefined) => {
    if (!wanted || wanted === own) return true;
    const a = wanted.split('.');
    const b = own?.split('.');
    return a.includes('x') && a.length === b?.length && a.every((part, at) => part === 'x' || part === b[at]);
  };
  /** What one request says about versions of code systems (`system-version` and the like), by system. */
  let versions: Record<'fallback' | 'force' | 'check', Map<string, string>>;
  /** Code systems a value set names that are not here, when that is to be answered and not refused. */
  let missing: { url: string; version?: string }[] | undefined;
  /** The version each code asked about names, by system. A value set that leaves the version open is read in that one. */
  let preferred = new Map<string, string>();
  function settle(given: Given) {
    const read = (name: string) => {
      const found = new Map<string, string>();
      for (const one of given.texts(name)) {
        const [url, version = ''] = split(one);
        if ((found.get(url) ?? version) !== version) throw new Refusal(400, 'exception', `Two versions of ${url} are given by ${name}.`, 'version-error');
        found.set(url, version);
      }
      return found;
    };
    versions = { fallback: read('system-version'), force: read('force-system-version'), check: read('check-system-version') };
    missing = undefined;
    preferred = new Map();
  }
  /** Why a version is not one the request allows. */
  const disallowed = (system: System) => {
    const wanted = versions.check.get(system.url);
    return sameVersion(wanted, system.about.version) ? undefined : `The version '${system.about.version}' is not allowed for the system '${system.url}': it is required to be '${wanted}' by a version check parameter`;
  };
  /** A canonical address may carry its version: `url|1.0`. */
  const split = (canonical: string): [string, string | undefined] => {
    const at = canonical.indexOf('|');
    return at < 0 ? [canonical, undefined] : [canonical.slice(0, at), canonical.slice(at + 1)];
  };
  const usable = (url: string, version?: string): System | undefined =>
    newest(extra.systems.filter((one) => one.url === url && sameVersion(version, one.about.version)), (one) => one.about.version) ??
    systems.find((one) => one.url === url && sameVersion(version, one.about.version));
  function systemBy(canonical: string, version?: string): System {
    const [url, own] = split(canonical);
    const found = usable(url, version ?? own);
    if (!found) throw absent(`A usable code system with URL ${url}${version ?? own ? `|${version ?? own}` : ''} could not be resolved.`);
    return found;
  }
  /** The value sets a definition drew on. */
  let usedSets = new Set<string>();
  /** `held` is what the value sets that lead here contain, the nearest first. */
  function setBy(canonical: string, version?: string, held: Resource[] = []): ValueSet {
    if (canonical.startsWith('#')) {
      const inside = held.find((one) => one.id === canonical.slice(1));
      if (inside?.resourceType === 'ValueSet') return inside as ValueSet;
    }
    const [url, own] = split(canonical);
    const found =
      newest(extra.sets.filter((one) => one.url === url && sameVersion(version ?? own, one.version)), (one) => one.version) ??
      sets.find((one) => (one.url === url || `${DRUG_SYSTEM}?fhir_vs` === url && one.id === 'ph-fda-products' || `${GENERIC_SYSTEM}?fhir_vs` === url && one.id === 'ph-generics') && sameVersion(version ?? own, one.version));
    if (!found) throw absent(`Could not find value set ${url}${version ?? own ? ` and version ${version ?? own}` : ''}.`);
    return found;
  }

  let work = 0;
  /** Everyone shares this service, so no request may keep it busy for long. */
  function spend(amount: number) {
    work += amount;
    if (work > MOST_WORK) throw new Refusal(422, 'too-costly', 'This takes too much work for one request. Ask for less at a time, or use the operations on the code system.', 'too-costly');
  }

  // ---- What a value set holds ----

  type Rule = (at: number) => boolean;
  /** The concepts of one system that a definition takes in, in the order they are given. */
  interface Part {
    system: System;
    /** Only these, when they are listed one by one. */
    listed?: Set<number>;
    is: Rule;
    /** How many rules `is` has. */
    rules: number;
    /** The value set names the version. */
    pinned?: boolean;
  }
  const rulesOf = (parts: Part[]) => parts.reduce((sum, part) => sum + part.rules + 1, 0);
  function partOf(include: ValueSetComposeInclude, depth: number, held: Resource[]): Part[] {
    spend(1000);
    const inside = (include.valueSet ?? []).map((url) => {
      const set = setBy(url, undefined, held);
      if (set.url && !url.startsWith('#')) usedSets.add(set.version ? `${set.url}|${set.version}` : set.url);
      return partsOf(set, depth + 1, held);
    });
    if (!include.system) {
      if (!inside.length) throw new Refusal(422, 'processing', 'An include needs a system or a valueSet.', 'vs-invalid');
      const [first, ...rest] = inside;
      return first!.map((part) => ({ ...part, rules: part.rules + rulesOf(rest.flat()), is: (at) => part.is(at) && rest.every((parts) => parts.some((other) => other.system === part.system && holds(other, at))) }));
    }
    const pinned = versions.force.get(include.system) ?? include.version;
    const named = preferred.get(include.system);
    const version = named && sameVersion(pinned, named) && usable(include.system, named) ? named : (pinned ?? versions.fallback.get(include.system));
    if (missing && !usable(include.system, version)) {
      missing.push({ url: include.system, version });
      return [];
    }
    const system = systemBy(include.system, version);
    const rules: Rule[] = (include.filter ?? []).map((one) => rule(system, one.property, one.op ?? laterOperator(one), one.value));
    for (const parts of inside) rules.push((at) => parts.some((other) => other.system === system && holds(other, at)));
    const listed = include.concept?.map(({ code }) => system.find(code)).filter((at) => at !== undefined);
    return [{ system, pinned: Boolean(include.version) && !include.version!.split('.').includes('x'), ...(listed && { listed: new Set(listed) }), rules: (include.filter ?? []).length + rulesOf(inside.flat()), is: (at) => rules.every((one) => one(at)) }];
  }
  /** An operator that R4 does not have yet, such as child-of, comes as an extension. */
  const laterOperator = (filter: NonNullable<ValueSetComposeInclude['filter']>[number]) =>
    (filter as { _op?: { extension?: { valueCode?: string }[] } })._op?.extension?.[0]?.valueCode as NonNullable<ValueSetComposeInclude['filter']>[number]['op'];
  const holds = (part: Part, at: number) => (!part.listed || part.listed.has(at)) && part.is(at);
  function rule(system: System, property: string, op: string, value: string): Rule {
    if (typeof value !== 'string' || typeof property !== 'string') throw new Refusal(422, 'processing', 'A filter needs a property, an op and a value.', 'vs-invalid');
    if (property === 'concept' || property === 'code') {
      const wanted = value.split(',').map((one) => system.find(one.trim()));
      const any = new Set(wanted);
      if (op === '=' || op === 'in') return (at) => any.has(at);
      if (op === 'not-in') return (at) => !any.has(at);
      const under = (at: number, top = wanted[0]) => {
        const seen = new Set<number>();
        const next = [...system.parents(at)];
        while (next.length) {
          const up = next.pop()!;
          // A list that came with the question may be one long chain.
          spend(1);
          if (up === top) return true;
          if (seen.has(up)) continue;
          seen.add(up);
          for (const over of system.parents(up)) next.push(over);
        }
        return false;
      };
      if (op === 'is-a') return (at) => at === wanted[0] || under(at);
      if (op === 'descendent-of') return (at) => under(at);
      if (op === 'is-not-a') return (at) => at !== wanted[0] && !under(at);
      if (op === 'child-of') return (at) => system.parents(at).includes(wanted[0]!);
      if (op === 'generalizes') return (at) => at === wanted[0] || (wanted[0] !== undefined && under(wanted[0], at));
      if (op === 'regex') {
        const matches = pattern(value);
        return (at) => matches(system.code(at));
      }
    } else {
      const values = new Set(op === 'in' || op === 'not-in' ? value.split(',').map((one) => one.trim()) : [value]);
      // Every distinct value is judged now.
      spend(system.size);
      const found = system.having(property, op === 'exists' ? () => true : (one) => values.has(one));
      if (!found) throw new Refusal(422, 'processing', `There is no declared filter called ${property} on code system ${system.url}`, 'vs-invalid');
      if (op === '=' || op === 'in') return found;
      if (op === 'not-in') return (at) => !found(at);
      if (op === 'exists') return value === 'false' ? (at) => !found(at) : found;
      if (op === 'regex') {
        const matches = pattern(value);
        return system.having(property, matches)!;
      }
    }
    throw new Refusal(422, 'not-supported', `The filter operator ${op} is not supported for ${property} on code system ${system.url}`, 'vs-invalid');
  }
  /** A regular expression from outside, on the whole text. What it costs counts like other work. */
  function pattern(source: string): (text: string) => boolean {
    const made = compile(source);
    if (!made) throw new Refusal(422, 'invalid', `The regex '${source}' is not valid`, 'vs-invalid');
    spend(1 + Math.ceil(made.work / 10));
    return (text) => {
      spend(Math.ceil(((text.length + 1) * made.size) / 10));
      return made.test(text);
    };
  }
  function partsOf(set: ValueSet, depth = 0, outer: Resource[] = []): Part[] {
    const held = [...((set as { contained?: Resource[] }).contained ?? []), ...outer];
    if (depth > 5) throw new Refusal(422, 'processing', 'The value sets refer to each other too deeply.', 'vs-invalid');
    if (!Array.isArray(set.compose?.include) || !set.compose.include.length) throw new Refusal(422, 'processing', 'The value set has no definition (compose.include).', 'vs-invalid');
    const out = (set.compose.exclude ?? []).flatMap((one) => partOf(one, depth, held));
    const active = set.compose.inactive === false;
    const all = set.compose.include.flatMap((one) => partOf(one, depth, held));
    spend(all.length * out.length);
    return all.map((part) => {
      const less = out.filter((other) => other.system === part.system);
      return less.length || active ? { ...part, rules: part.rules + rulesOf(less) + 1, is: (at: number) => part.is(at) && !less.some((other) => holds(other, at)) && !(active && part.system.inactive(at)) } : part;
    });
  }

  function chosen(given: Given, id?: string): ValueSet {
    if (id !== undefined) {
      const found = sets.find((one) => one.id === id);
      if (!found) throw absent(`ValueSet/${id} is not known`);
      const version = given.text('valueSetVersion');
      if (version) return setBy(found.url!, version);
      return found;
    }
    const sent = given.object<ValueSet>('valueSet');
    if (sent) {
      if (sent.resourceType !== 'ValueSet') throw invalid('valueSet has to be a ValueSet resource.');
      return sent;
    }
    const url = given.text('url');
    if (!url) throw invalid('One of the in parameters url or valueSet must be provided');
    return setBy(url, given.text('valueSetVersion'));
  }

  const R5 = 'http://hl7.org/fhir/5.0/StructureDefinition/extension-ValueSet.expansion';
  /** The status of a concept that is not simply in use, for a list that came with the question. */
  const statusOf = (system: System, at: number) => {
    if (!system.supplied) return undefined;
    const [status] = standardValues(system.about, 'status')!(system.concept(at));
    return status && status !== 'active' ? status : undefined;
  };

  /** Each code under the one above it, where that one is in the answer too. */
  function nested(page: { system: System; at: number }[], entries: ValueSetExpansionContains[]): ValueSetExpansionContains[] {
    const places = new Map<System, Map<number, number>>();
    page.forEach(({ system, at }, place) => (places.get(system) ?? places.set(system, new Map()).get(system)!).set(at, place));
    const top: ValueSetExpansionContains[] = [];
    page.forEach(({ system, at }, place) => {
      // Only under one that came before, so that a list that runs in a circle loses nothing.
      const above = system.parents(at).map((one) => places.get(system)!.get(one)).find((one) => one !== undefined && one < place);
      if (above === undefined) top.push(entries[place]!);
      else (entries[above]!.contains ??= []).push(entries[place]!);
    });
    return top;
  }

  function expand(given: Given, id?: string): ValueSet {
    for (const name of ['context', 'contextDirection', 'date']) if (given.has(name)) throw new Refusal(422, 'not-supported', `The parameter ${name} is not supported.`);
    const set = chosen(given, id);
    const filter = given.text('filter')?.slice(0, LONGEST_FILTER);
    const asked = given.count('count');
    const count = Math.min(asked ?? LARGEST_PAGE, LARGEST_PAGE);
    const offset = given.count('offset') ?? 0;
    const activeOnly = given.flag('activeOnly');
    const forUI = given.has('excludeNotForUI') ? given.flag('excludeNotForUI') : undefined;
    const designations = given.flag('includeDesignations');
    const shown = given.texts('property');
    const definitions = given.flag('includeDefinition');
    for (const one of [...given.texts('system-version'), ...given.texts('force-system-version'), ...given.texts('check-system-version')]) {
      const [url] = split(one);
      if (systems.some((system) => system.url === url)) systemBy(one);
    }
    const left = given.texts('exclude-system').map((one) => split(one)[0]);
    const words = [...new Set(wordsIn(filter ?? ''))];
    // Nothing is nested here, and it is said when a client asks for that.
    const flat = given.has('excludeNested') ? given.flag('excludeNested') : undefined;
    // Only signs: nothing can match.
    const never = Boolean(filter?.trim()) && !words.length;
    const parts = partsOf(set).filter((part) => !left.includes(part.system.url));
    for (const { system } of parts) {
      const why = disallowed(system);
      if (why) throw new Refusal(400, 'exception', why, 'version-error');
    }
    const found: { system: System; at: number; rank: number }[] = [];
    const seen = new Map<System, Set<number>>();
    for (const part of parts) {
      const { system } = part;
      const texts = words.length ? system.words() : [];
      const more = parts.length > 1 || part.listed ? (seen.get(system) ?? seen.set(system, new Set()).get(system)!) : undefined;
      const phrase = words.join(' ');
      const consider = (at: number) => {
        if (more?.has(at) || (activeOnly && system.inactive(at)) || (forUI && system.supplied && isAbstract(system.about, system.concept(at))) || !words.every((word) => texts[at]!.includes(` ${word}`)) || !part.is(at)) return;
        more?.add(at);
        // The name itself, then what begins with it, then the rest.
        const text = texts[at];
        found.push({ system, at, rank: !text || !text.startsWith(` ${phrase}`) ? 2 : text.length === phrase.length + 1 || text[phrase.length + 1] === ' ' ? 0 : 1 });
      };
      if (never) continue;
      spend((part.listed?.size ?? system.size) * (1 + part.rules + words.length));
      if (part.listed) part.listed.forEach(consider);
      else for (let at = 0; at < system.size; at++) consider(at);
    }
    // Without a limit a client expects everything, which would not fit.
    if (asked === undefined && found.length > LARGEST_PAGE) {
      throw new Refusal(422, 'too-costly', `The value set has ${found.length} codes, which is more than fits in one answer. Ask for pages with count (at most ${LARGEST_PAGE}) and offset, or narrow it with filter.`, 'too-costly');
    }
    spend(Math.min(count, Math.max(found.length - offset, 0)) * WRITTEN);
    if (words.length) found.sort((a, b) => a.rank - b.rank);
    const used = [...new Set(parts.map((part) => part.system))];
    const paged = given.has('offset') || given.has('count');
    const { compose, text: _, ...head } = set;
    const page = found.slice(offset, offset + count);
    /** The properties that are said of some code, and what each means. */
    const declared = new Map<string, string>();
    const entries = page.map(({ system, at }): ValueSetExpansionContains => {
      const concept = designations || shown.length ? system.concept(at) : undefined;
      const status = statusOf(system, at);
      const properties = [
        ...(shown.includes('definition') && concept?.definition ? [{ code: 'definition', valueString: concept.definition }] : []),
        ...(concept?.property?.filter((one) => shown.includes(one.code)) ?? []),
        ...(status && !shown.includes('status') ? [{ code: 'status', valueCode: status }] : []),
      ];
      for (const { code } of properties) {
        declared.set(code, system.about.property?.find((one) => one.code === code)?.uri ?? `http://hl7.org/fhir/concept-properties#${code}`);
      }
      return {
        ...(properties.length && {
          extension: properties.map(({ code, ...value }) => ({ url: `${R5}.contains.property`, extension: [{ url: 'code', valueCode: code }, { url: 'value', ...value }] })),
        }),
        system: system.url,
        ...(system.supplied && isAbstract(system.about, system.concept(at)) && { abstract: true }),
        ...(system.inactive(at) && { inactive: true }),
        code: system.code(at),
        display: system.display(at),
        ...(designations && concept?.designation?.length && { designation: concept.designation }),
      };
    });
    return {
      ...head,
      ...(definitions && compose && { compose }),
      resourceType: 'ValueSet',
      status: set.status ?? 'active',
      expansion: {
        identifier: `urn:uuid:${uuid()}`,
        timestamp: new Date().toISOString(),
        total: found.length,
        ...(paged && { offset }),
        parameter: [
          ...(['system-version', 'force-system-version', 'check-system-version'] as const).flatMap((name) => given.texts(name).map((valueUri) => ({ name, valueUri }))),
          ...used.map(({ url, about }) => ({ name: 'used-codesystem', valueUri: about.version ? `${url}|${about.version}` : url })),
          // Our own lists also under the name that callers already read.
          ...used.filter((one) => !one.supplied).map(({ url, about }) => ({ name: 'version', valueUri: `${url}|${about.version}` })),
          ...[...usedSets].map((valueUri) => ({ name: 'used-valueset', valueUri })),
          ...(filter !== undefined ? [{ name: 'filter', valueString: filter }] : []),
          ...(given.has('offset') ? [{ name: 'offset', valueInteger: offset }] : []),
          ...(asked !== undefined ? [{ name: 'count', valueInteger: count }] : []),
          ...(given.has('activeOnly') ? [{ name: 'activeOnly', valueBoolean: activeOnly }] : []),
          ...(designations ? [{ name: 'includeDesignations', valueBoolean: true }] : []),
          ...(definitions ? [{ name: 'includeDefinition', valueBoolean: true }] : []),
          ...(flat !== undefined ? [{ name: 'excludeNested', valueBoolean: flat }] : []),
          ...(forUI !== undefined ? [{ name: 'excludeNotForUI', valueBoolean: forUI }] : []),
        ],
        ...(declared.size && {
          extension: [...declared].map(([code, uri]) => ({ url: `${R5}.property`, extension: [{ url: 'code', valueCode: code }, { url: 'uri', valueUri: uri }] })),
        }),
        contains: some(flat === false && !paged && filter === undefined && !parts.some((part) => part.listed) ? nested(page, entries) : entries),
      },
    };
  }

  // ---- One code ----

  /** The code that is asked for, in the ways an operation allows. */
  function codings(given: Given, named = 'system'): Coding[] {
    const coding = given.object<Coding>('coding');
    if (coding) return [coding];
    const several = given.object<{ coding?: Coding[] }>('codeableConcept')?.coding;
    if (several?.length) return several;
    const code = given.text('code');
    if (!code) return [];
    const canonical = given.text(named);
    const [url, version] = named === 'url' && canonical ? split(canonical) : [canonical, undefined];
    return [{ system: url, version: given.text(named === 'url' ? 'version' : 'systemVersion') ?? version, code, display: given.text('display') }];
  }

  function lookup(given: Given): Parameters {
    const [coding] = codings(given);
    if (!coding?.code || !coding.system) throw invalid('Either a code and system or a coding are required.');
    const system = systemBy(coding.system, given.text('version') ?? coding.version);
    const at = system.find(coding.code);
    if (at === undefined) throw new Refusal(404, 'not-found', `The code ${coding.code} (${system.url}:${system.about.version}) was not found.`, 'invalid-code');
    const concept = system.concept(at);
    const wanted = given.texts('property');
    const all = !wanted.length || wanted.includes('*');
    // Asked for some, only those are given.
    const designated = all || wanted.includes('designation');
    return {
      resourceType: 'Parameters',
      parameter: [
        { name: 'code', valueCode: concept.code },
        { name: 'display', valueString: concept.display },
        ...(system.supplied
          ? [
              ...(all ? [{ name: 'abstract', valueBoolean: isAbstract(system.about, concept) }] : []),
              ...((all || wanted.includes('definition')) && concept.definition ? [{ name: 'definition', valueString: concept.definition }] : []),
              ...(['inactive', 'notSelectable'] as const)
                .filter((code) => (all || wanted.includes(code)) && !concept.property?.some((one) => one.code === code))
                .map((code) => ({ name: 'property', part: [{ name: 'code', valueCode: code }, { name: 'value', valueBoolean: code === 'inactive' ? system.inactive(at) : isAbstract(system.about, concept) }] })),
            ]
          : []),
        { name: 'name', valueString: system.about.title },
        { name: 'system', valueUri: system.url },
        { name: 'version', valueString: system.about.version },
        ...(concept.property ?? []).filter((one) => all || wanted.includes(one.code)).map(({ code, ...value }): ParametersParameter => {
          const [[key, said]] = Object.entries(value) as [[string, unknown]];
          return { name: 'property', part: [{ name: 'code', valueCode: code }, { name: 'value', [key]: said }] };
        }),
        ...(designated ? (concept.designation ?? []) : []).map((one): ParametersParameter => ({
          name: 'designation',
          part: [...(one.language ? [{ name: 'language', valueCode: one.language }] : []), ...(one.use ? [{ name: 'use', valueCoding: one.use }] : []), { name: 'value', valueString: one.value }],
        })),
      ],
    };
  }

  /** An issue and the part of the code it is about: 'code', 'system', 'version', 'display', or '' for all of it. */
  interface Verdict {
    /** The code is one of the value set, or of the code system. */
    member: boolean;
    /** Something is wrong whatever the other codings say. */
    wrong: boolean;
    parameters: ParametersParameter[];
    issues: OperationOutcomeIssue[];
    /** A system that is not known, of the code or of the value set. */
    unknown?: string;
    causedBy?: string;
    /** Whether it is in the value set cannot be told. */
    untold?: boolean;
    /** A name that is not one of ours for a code of our own list, as an older label would be. */
    misnamed?: OperationOutcomeIssue;
  }
  /** For an issue that no single part of the code is to blame for. */
  const NOWHERE = '-';
  const problem = (code: OperationOutcomeIssue['code'], kind: string, text: string, field: string, severity: OperationOutcomeIssue['severity'] = 'error'): OperationOutcomeIssue => ({
    severity,
    code,
    details: { coding: [{ system: ISSUE, code: kind }], text },
    expression: [field],
  });
  /** Names of the list here may differ in their spacing too. */
  const same = (system: System, a: string, b: string) => {
    const plain = (text: string) => (system.supplied ? text : text.replace(/\s+/g, ' ')).trim().toLowerCase();
    return plain(a) === plain(b);
  };
  interface Question {
    parts?: Part[];
    /** Code systems the value set names that are not here. */
    missing?: { url: string; version?: string }[];
    named?: string;
    infer: boolean;
    activeOnly: boolean;
    lenient: boolean;
  }
  function judge(coding: Coding, { parts, missing, infer, activeOnly, lenient }: Question): Verdict {
    const verdict: Verdict = { member: false, wrong: false, parameters: [], issues: [] };
    const { parameters, issues } = verdict;
    const wrong = (issue: OperationOutcomeIssue) => {
      issues.push(issue);
      verdict.wrong = true;
    };
    const { code } = coding;
    let url = coding.system;
    if (code) parameters.push({ name: 'code', valueCode: code });
    if (url) parameters.push({ name: 'system', valueUri: url });
    if (!code || (!url && !infer)) {
      issues.push(problem('invalid', 'invalid-data', code ? 'A coding has no system, so it cannot be validated' : 'A coding has no code, so it cannot be validated', '', 'warning'));
      return verdict;
    }
    if (!url) {
      // The one system in which the value set has this code.
      const found = new Set((parts ?? []).filter(({ system, ...part }) => {
        const at = system.find(code);
        return at !== undefined && holds({ system, ...part }, at);
      }).map((part) => part.system.url));
      if (found.size !== 1) {
        issues.push(problem('not-found', 'cannot-infer', `The system of the code '${code}' could not be told from the value set`, 'code'));
        return verdict;
      }
      [url] = found;
      parameters.push({ name: 'system', valueUri: url });
    }
    if (url!.includes('/ValueSet/')) issues.push(problem('invalid', 'invalid-data', `The system ${url} is the address of a value set, not of a code system`, 'system'));
    else if (!/^[a-z][a-z0-9+.-]*:/i.test(url!)) issues.push(problem('invalid', 'invalid-data', `Coding.system must be an absolute reference, not a local reference`, 'system'));

    const named = versions.force.get(url!) ?? coding.version;
    // The systems of this address that the value set takes, the newest first.
    const taken = [...new Set((parts ?? []).filter((part) => part.system.url === url).map((part) => part.system))].sort((a, b) => (b.about.version ?? '').localeCompare(a.about.version ?? '', undefined, { numeric: true }));
    const absentFromSet = missing?.find((one) => one.url === url);
    /** Whether the value set takes the code in this version of the system. */
    const takes = (one: System) => {
      const at = one.find(code);
      return at !== undefined && parts!.some((part) => part.system === one && holds(part, at));
    };
    // Without a version, any the value set takes may be the one that has it.
    let system = named !== undefined ? taken.find((one) => sameVersion(named, one.about.version)) : (taken.find(takes) ?? taken.find((one) => one.find(code) !== undefined) ?? taken[0]);
    const unknownVersion = (version: string) => {
      const known = [...extra.systems, ...systems].filter((one) => one.url === url).map((one) => one.about.version);
      return problem('not-found', 'not-found', `A definition for CodeSystem '${url}' version '${version}' could not be found, so the code cannot be validated.${known.length ? ` Valid versions: ${known.join(', ')}` : ''}`, 'system');
    };
    const notTaken = (taking: string | undefined, severity?: OperationOutcomeIssue['severity']) =>
      problem('invalid', 'vs-invalid', `The version '${coding.version}' of '${url}' is not the one the value set takes, '${taking}'`, 'version', severity);
    if (!system && taken.length) {
      // Another version is asked than the value set takes.
      system = taken[0]!;
      const pinned = parts!.some((part) => part.system === system && part.pinned);
      if (usable(url!, named)) wrong(notTaken(system.about.version));
      else {
        if (pinned) wrong(notTaken(system.about.version));
        wrong(unknownVersion(named!));
        if (!pinned) issues.push(notTaken(system.about.version, 'warning'));
        verdict.causedBy = `${url}|${named}`;
      }
    }
    if (!system) {
      system = usable(url!, named);
      if (system && absentFromSet) {
        if (coding.version) wrong(notTaken(absentFromSet.version));
        wrong(unknownVersion(absentFromSet.version!));
        verdict.causedBy = `${url}|${absentFromSet.version}`;
        verdict.untold = true;
      }
    }
    if (!system && usable(url!)) {
      system = usable(url!)!;
      wrong(unknownVersion(named!));
      if (parts) issues.push(problem('invalid', 'vs-invalid', 'Unable to check whether the code is in the value set', 'version', 'warning'));
      verdict.causedBy = `${url}|${named}`;
    }
    if (!system) {
      issues.push(problem('not-found', 'not-found', `A definition for CodeSystem '${url}${named ? `|${named}` : ''}' could not be found, so the code cannot be validated`, 'system'));
      if (absentFromSet) {
        verdict.causedBy = absentFromSet.version ? `${url}|${absentFromSet.version}` : url;
        verdict.untold = true;
      } else verdict.unknown = named ? `${url}|${named}` : url;
      return verdict;
    }
    const version = system.about.version;
    /** The value set also takes a version that is not known, which may hold what this one does not. */
    const alsoTakes = () => {
      if (!absentFromSet?.version || verdict.causedBy) return;
      wrong(unknownVersion(absentFromSet.version));
      verdict.causedBy = `${url}|${absentFromSet.version}`;
      verdict.untold = true;
    };
    const why = disallowed(system);
    if (why) wrong(problem('exception', 'version-error', why, NOWHERE));
    const at = system.find(code);
    if (at === undefined) {
      if (version) parameters.push({ name: 'version', valueString: version });
      wrong(problem('code-invalid', 'invalid-code', `Unknown code '${code}' in the CodeSystem '${url}' version '${version}'`, 'code'));
      alsoTakes();
      return verdict;
    }
    // The code stays as it was asked; the right way of writing it is said beside it.
    if (code !== system.code(at)) {
      parameters.push({ name: 'normalized-code', valueCode: system.code(at) });
      issues.push(problem('business-rule', 'code-rule', `The code '${code}' differs from the correct code '${system.code(at)}' by case. Although the code system '${url}|${version}' is case insensitive, implementers are strongly encouraged to use the correct case anyway`, 'code', 'information'));
    }
    if (version) parameters.push({ name: 'version', valueString: version });
    parameters.push({ name: 'display', valueString: system.display(at) });
    // Where no version of the system is named, some code systems want to be told.
    if (!coding.version && (system.about as { versionNeeded?: boolean }).versionNeeded) {
      issues.push(problem('business-rule', 'invalid-data', `The code system '${url}' says that its version has to be named wherever it is used`, 'version', 'warning'));
    }
    const taking = (part: Part) => part.system === system && holds(part, at);
    verdict.member = !parts || parts.some(taking);
    if (!verdict.member) alsoTakes();
    if (verdict.member && activeOnly && system.inactive(at)) {
      verdict.member = false;
      wrong(problem('business-rule', 'code-rule', `The code '${code}' is valid but is not active`, 'code'));
    }
    const names = [system.display(at), ...(system.concept(at).designation ?? []).map((one) => one.value)];
    if (coding.display && !names.some((one) => same(system, one, coding.display!))) {
      const issue = problem('invalid', 'invalid-display', `Wrong Display Name '${coding.display}' for ${url}#${code}. Valid display is one of: ${names.map((one) => `'${one}'`).join(', ')}`, 'display', lenient ? 'warning' : 'error');
      if (lenient) issues.push(issue);
      else if (system.supplied) wrong(issue);
      else {
        issues.push(issue);
        verdict.misnamed = issue;
      }
    }
    if (system.inactive(at)) {
      const properties = system.concept(at).property;
      const status = properties?.find((one) => one.code === 'status')?.valueCode;
      parameters.push({ name: 'inactive', valueBoolean: true }, ...(status && status !== 'active' ? [{ name: 'status', valueString: status }] : []));
      const noted = properties?.map((one) => NOTED[one.valueString ?? '']).find(Boolean) ?? `has a status of ${status && status !== 'active' ? status : 'inactive'}`;
      issues.push(problem('business-rule', 'code-comment', `The concept '${code}' ${noted} and its use should be reviewed`, '', 'warning'));
    }
    return verdict;
  }

  /** Checks a code, a Coding or a CodeableConcept, against a value set or else a code system. */
  function validate(given: Given, set?: ValueSet, system?: string): Parameters {
    settle(given);
    const concept = given.object<{ coding?: Coding[] }>('codeableConcept');
    const whole = concept || given.has('coding');
    let asked = concept ? (concept.coding ?? []) : codings(given, set ? 'system' : 'url');
    let parts: Part[] | undefined;
    let named: string | undefined;
    /** The value set as read for one coding: where it leaves a version open, that coding's is meant. */
    const readings = new Map<string, { parts: Part[]; missing: { url: string; version?: string }[] }>();
    const reading = (coding?: Coding) => {
      const key = coding?.system && coding.version ? `${coding.system}|${coding.version}` : '';
      let found = readings.get(key);
      if (!found) {
        preferred = new Map(key ? [[coding!.system!, coding!.version!]] : []);
        missing = [];
        readings.set(key, (found = { parts: partsOf(set!), missing }));
      }
      return found;
    };
    if (set) {
      parts = reading().parts;
      named = `${set.url ?? ''}${set.version ? `|${set.version}` : ''}`;
    }
    if (!concept && (!asked.length || (!whole && !asked[0]!.code))) throw invalid('A code, a coding or a codeableConcept is required.');
    if (asked.some((one) => (one?.code !== undefined && typeof one.code !== 'string') || typeof one !== 'object')) throw invalid('A code has to be a text.');
    // In a value set of the list here, with one code system, a code can go without saying which.
    const plain = Boolean(parts?.length) && parts!.every((part) => !part.system.supplied && part.system === parts![0]!.system);
    const infer = given.flag('inferSystem') || (!concept && !given.has('coding') && plain);
    if (!whole && parts && !asked[0]!.system && !infer) throw invalid('A code needs its system, or inferSystem.');
    if (!parts) {
      const [url, version] = split(system ?? given.text('url') ?? '');
      asked = asked.map((one) => ({ ...one, system: one.system ?? (whole && !url ? undefined : url || undefined), version: one.version ?? (!one.system || one.system === url ? (given.text('version') ?? version) : undefined) }));
      if (!whole && !asked[0]!.system) throw invalid('The url of the code system is required.');
      // A code of another system says nothing about this one.
      if (url) asked = asked.filter((one) => one.system === url);
      if (!asked.length && concept?.coding?.length) throw invalid(`The coding is not of the code system ${url}.`);
    }
    spend(asked.length * (WRITTEN + rulesOf(parts ?? [])));
    const question: Question = { parts, named, infer, activeOnly: given.flag('activeOnly'), lenient: given.flag('lenient-display-validation') };
    const verdicts = asked.map((one) => judge(one, set ? { ...question, ...reading(one) } : question));
    const member = verdicts.some((one) => one.member);
    // Beside a coding that is right in every way, an older name on another one is only worth a warning.
    const vouched = verdicts.some((one) => one.member && !one.wrong && !one.misnamed);
    for (const one of verdicts) {
      if (!one.misnamed) continue;
      if (vouched) one.misnamed.severity = 'warning';
      else one.wrong = true;
    }
    // Where in the question a problem lies, as it was asked.
    const place = (at: number, field: string) => {
      const base = concept ? `CodeableConcept.coding[${at}]` : given.has('coding') ? 'Coding' : '';
      return [base, field].filter(Boolean).join('.') || 'code';
    };
    const outside = (what: Coding) => `The provided code '${what.system ?? ''}${what.version ? `|${what.version}` : ''}#${what.code}' was not found in the value set '${named}'`;
    const issues: OperationOutcomeIssue[] = [];
    if (parts && !member && !verdicts.some((one) => one.untold)) {
      const single = !concept && asked[0]!.code && (asked[0]!.system || infer);
      if (concept) issues.push({ ...problem('code-invalid', 'not-in-vs', `No valid coding was found for the value set '${named}'`, ''), expression: undefined });
      else if (single) issues.push({ ...problem('code-invalid', 'not-in-vs', outside(asked[0]!), 'code'), expression: [given.has('coding') ? 'Coding.code' : 'code'] });
    }
    verdicts.forEach((verdict, at) => {
      const what = asked[at]!;
      if (parts && concept && !verdict.member && !verdict.untold && what.code) {
        issues.push({ ...problem('code-invalid', 'this-code-not-in-vs', outside(what), 'code', 'information'), expression: [place(at, 'code')] });
      }
      for (const issue of verdict.issues) {
        const where = place(at, issue.expression![0]!);
        // Another coding is good, so one of an unknown system is only worth a warning.
        const severity = member && verdict.unknown && !verdict.wrong && issue.details!.coding![0]!.code === 'not-found' ? 'warning' : issue.severity;
        issues.push({ ...issue, severity, expression: issue.expression![0] === NOWHERE ? undefined : [where] });
      }
    });
    for (const issue of issues) if (issue.expression) issue.location = issue.expression;
    const result = member && !verdicts.some((one) => one.wrong);
    const best = verdicts.find((one) => one.member && !one.wrong) ?? verdicts.find((one) => one.member) ?? (concept ? undefined : verdicts[0]);
    const heavy = issues.filter((one) => one.severity !== 'information');
    const message = (heavy.length ? heavy : issues).map((one) => one.details!.text).join('; ');
    const none = !parts && !member && verdicts.every((one) => one.unknown);
    const unique = (list: (string | undefined)[]) => [...new Set(list.filter((one) => one !== undefined))];
    return {
      resourceType: 'Parameters',
      parameter: [
        { name: 'result', valueBoolean: result },
        ...(concept ? [{ name: 'codeableConcept', valueCodeableConcept: concept }] : []),
        ...(best?.parameters ?? []),
        ...(none && concept ? [] : unique(verdicts.map((one) => one.unknown))).map((valueCanonical) => ({ name: 'x-unknown-system', valueCanonical })),
        ...unique([...verdicts.map((one) => one.causedBy), ...(none && concept ? verdicts.map((one) => one.unknown) : [])]).map((valueCanonical) => ({ name: 'x-caused-by-unknown-system', valueCanonical })),
        ...(issues.length ? [{ name: 'issues', resource: outcome(...issues) }, { name: 'message', valueString: message }] : []),
      ],
    };
  }

  function subsumes(given: Given): Parameters {
    const a = given.object<Coding>('codingA') ?? { system: given.text('system'), code: given.text('codeA') };
    const b = given.object<Coding>('codingB') ?? { system: given.text('system'), code: given.text('codeB') };
    if (!a.code || !b.code || !a.system || a.system !== b.system) throw invalid('Two codes of one system are required.');
    if (a.version && b.version && a.version !== b.version) throw invalid('Both codings have to be of one version.');
    const system = systemBy(a.system, given.text('version') ?? a.version ?? b.version);
    // Each may name the version it is of.
    for (const { version } of [a, b]) if (version) systemBy(a.system, version);
    const [first, second] = [a, b].map(({ code }) => {
      const at = system.find(code!);
      if (at === undefined) throw new Refusal(404, 'not-found', `The code ${code} (${system.url}:${system.about.version}) was not found.`, 'invalid-code');
      return at;
    }) as [number, number];
    const over = (top: number, low: number) => rule(system, 'concept', 'descendent-of', system.code(top))(low);
    return { resourceType: 'Parameters', parameter: [{ name: 'outcome', valueCode: first === second ? 'equivalent' : over(first, second) ? 'subsumes' : over(second, first) ? 'subsumed-by' : 'not-subsumed' }] };
  }

  // ---- To other code systems ----

  type Equivalence = 'equivalent' | 'wider';
  /** The target of one concept of the source. */
  function target(mapping: Mapping, at: number): { to: Code; equivalence: Equivalence } | undefined {
    if (mapping.target === CVX) {
      const to = cell<Code>(table, 'cvx', at);
      return to && { to, equivalence: 'wider' };
    }
    const generic = mapping.source === GENERIC_SYSTEM ? table.generics[at]! : undefined;
    const id = generic ? generic.rxnorm : cell<string>(table, 'rxnorm', at);
    return id ? { to: { code: id, display: table.concepts[id]! }, equivalence: generic?.exact ? 'equivalent' : 'wider' } : undefined;
  }
  const sourceOf = (mapping: Mapping) => systems.find((one) => one.url === mapping.source)!;
  /** What is to be translated, under the names of R5. */
  function sourced(given: Given): Coding[] {
    const coding = given.object<Coding>('sourceCoding');
    if (coding) return [coding];
    const several = given.object<{ coding?: Coding[] }>('sourceCodeableConcept')?.coding;
    if (several?.length) return several;
    return [{ system: given.text('sourceSystem') ?? given.text('system'), code: given.text('sourceCode'), version: given.text('sourceVersion') ?? given.text('version') }];
  }
  function translate(given: Given, id?: string): Parameters {
    const [url, urlVersion] = split(given.text('url') ?? '');
    const [wanted, wantedVersion] = split((given.text('targetsystem') ?? given.text('targetSystem') ?? given.text('target') ?? '').replace(/\?fhir_vs$/, ''));
    const reverse = given.flag('reverse');
    const asked = given.has('sourceCoding') || given.has('sourceCodeableConcept') || given.has('sourceCode')
      ? sourced(given)
      : codings(given);
    if (!asked.length || asked.some((one) => !one.code || !one.system)) throw invalid('Either a code and system, a coding or a codeableConcept are required.');
    let used = mappings.filter((one) => (id === undefined || one.id === id) && (!url || one.resource.url === url));
    if (!used.length) throw absent(`Could not find concept map ${url || id}.`);
    for (const version of [urlVersion, given.text('conceptMapVersion')]) if (!sameVersion(version, table.version)) throw absent(`Could not find concept map ${url || id || ''} and version ${version}.`);
    for (const { system, version = given.text('version') } of asked) if (version && systems.some((one) => one.url === system)) systemBy(system!, version);
    // A value set may take in only some of a code system.
    const within = wanted && !systems.some((one) => one.url === wanted) && sets.some((one) => one.url === wanted) ? partsOf(setBy(wanted, wantedVersion)) : undefined;
    used = used.filter((one) => !wanted || wanted === (reverse ? one.source : one.target) || sets.some((set) => set.url === wanted && set.compose!.include[0]!.system === (reverse ? one.source : one.target)));
    const match: ParametersParameter[] = [];
    for (const { system: from, code, version = given.text('version') } of asked) {
      for (const mapping of used) {
        spend(WRITTEN);
        const source = sourceOf(mapping);
        const add = (equivalence: string, system: string, version: string | undefined, to: Code) => {
          if (match.length >= LARGEST_PAGE) throw new Refusal(422, 'too-costly', `Translation is limited to ${LARGEST_PAGE} matches.`);
          match.push({ name: 'match', part: [{ name: 'equivalence', valueCode: equivalence }, { name: 'concept', valueCoding: { system, ...(version && { version }), code: to.code, display: to.display } }, { name: 'source', valueUri: mapping.resource.url }] });
        };
        if (!reverse && from === mapping.source) {
          const at = source.find(code!);
          const found = at === undefined ? undefined : target(mapping, at);
          if (found) add(found.equivalence, mapping.target, mapping.targetVersion, found.to);
        } else if (reverse && from === mapping.target) {
          if (!sameVersion(version, mapping.targetVersion)) throw absent(`Code system ${from} version ${version} is unavailable in this map.`);
          spend(source.size);
          for (let at = 0; at < source.size && match.length < LARGEST_PAGE; at++) {
            const found = target(mapping, at);
            if (found && found.to.code === code && (!within || within.some((part) => part.system === source && holds(part, at)))) add(found.equivalence === 'wider' ? 'narrower' : 'equivalent', mapping.source, source.about.version, { code: source.code(at), display: source.display(at) });
          }
        }
      }
    }
    const { system, code } = asked[0]!;
    return {
      resourceType: 'Parameters',
      parameter: match.length ? [{ name: 'result', valueBoolean: true }, ...match] : [{ name: 'result', valueBoolean: false }, { name: 'message', valueString: `No mappings could be found for ${code} (${system})` }],
    };
  }

  /** A whole code system or map. */
  function whole(id: string): CodeSystem | ConceptMap | undefined {
    const system = systems.find((one) => one.about.id === id);
    if (system) return { ...system.about, concept: Array.from({ length: system.size }, (_, at) => system.concept(at)) };
    const mapping = mappings.find((one) => one.id === id);
    if (!mapping) return undefined;
    const source = sourceOf(mapping);
    const element = Array.from({ length: source.size }, (_, at) => {
      const found = target(mapping, at);
      return found && { code: source.code(at), display: source.display(at), target: [{ code: found.to.code, display: found.to.display, equivalence: found.equivalence }] };
    }).filter((one) => one !== undefined);
    return { ...mapping.resource, group: [{ source: mapping.source, sourceVersion: table.version, target: mapping.target, targetVersion: mapping.targetVersion, element }] };
  }

  // ---- What there is ----

  type Listed = CodeSystem | ValueSet | ConceptMap;
  const listed: Record<string, Listed[]> = { CodeSystem: systems.map((one) => one.about), ValueSet: sets, ConceptMap: mappings.map((one) => one.resource) };
  const SUBSETTED = { tag: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationValue', code: 'SUBSETTED' }] };
  const summary = (one: Listed): Listed => {
    if (one.resourceType === 'CodeSystem') {
      const { concept: _, ...rest } = one;
      return { ...rest, meta: SUBSETTED };
    }
    if (one.resourceType === 'ValueSet') {
      const { compose: _, ...rest } = one;
      return { ...rest, meta: SUBSETTED };
    }
    return { ...one, meta: SUBSETTED };
  };
  function read(type: string, id: string, query: URLSearchParams): Answer {
    const one = listed[type]!.find((each) => each.id === id);
    if (!one) throw absent(`${type}/${id} is not known`);
    if (query.get('_summary') === 'true') return { status: 200, body: summary(one) };
    if (LARGE.has(id)) {
      const short = summary(one);
      return { status: 200, body: short.resourceType === 'CodeSystem' ? ({ ...short, content: 'not-present' } as CodeSystem) : short };
    }
    if (type === 'ConceptMap') spend(table.count);
    return { status: 200, body: type === 'ConceptMap' ? whole(id)! : one };
  }
  const SEARCH = ['_id', 'url', 'version', 'name', 'title', 'status'] as const;
  function search(type: string, query: URLSearchParams): Bundle {
    const found = listed[type]!.filter((one) =>
      [...query].every(([key, value]) => {
        const [name, modifier] = key.split(':') as [string, string | undefined];
        if (type === 'CodeSystem' && name === 'system') return value === one.url;
        if (!(SEARCH as readonly string[]).includes(name)) return true;
        const own = String(name === '_id' ? one.id : (one as unknown as Record<string, unknown>)[name] ?? '');
        if (name !== 'name' && name !== 'title') return value.split(',').includes(own);
        const [a, b] = [own.toLowerCase(), value.toLowerCase()];
        return modifier === 'exact' ? own === value : modifier === 'contains' ? a.includes(b) : a.startsWith(b);
      }),
    );
    const used = [...query].filter(([key]) => (SEARCH as readonly string[]).includes(key.split(':')[0]!) || key === '_summary' || (type === 'CodeSystem' && key === 'system'));
    return {
      resourceType: 'Bundle',
      type: 'searchset',
      total: found.length,
      link: [{ relation: 'self', url: `${BASE}/${type}${used.length ? `?${new URLSearchParams(used)}` : ''}` }],
      // The large ones are always given without their content here.
      ...(found.length && query.get('_summary') !== 'count' && {
        entry: found.map((one) => ({ fullUrl: `${BASE}/${type}/${one.id}`, resource: query.get('_summary') === 'true' || one.resourceType !== 'ValueSet' ? summary(one) : one, search: { mode: 'match' as const } })),
      }),
    };
  }

  const definition = (name: string) => `http://hl7.org/fhir/OperationDefinition/${name}`;
  const OPERATIONS: Record<string, string[]> = { CodeSystem: ['lookup', 'validate-code', 'subsumes'], ValueSet: ['expand', 'validate-code'], ConceptMap: ['translate'] };
  const kept = { status: 'active' as const, date: table.date, publisher: 'Rx Builder', kind: 'instance' as const, software: { name: 'Rx Builder terminology service', version: table.version, releaseDate: table.date } };
  const capability = (): CapabilityStatement => ({
    resourceType: 'CapabilityStatement',
    id: 'rx-builder-terminology',
    url: `${BASE}/metadata`,
    version: table.version,
    name: 'RxBuilderTerminology',
    title: 'Medicines, vaccines and devices registered in the Philippines',
    ...kept,
    description: `A public, read-only terminology service. It needs no sign-in and keeps nothing of what is asked. Do not send anything about a patient.`,
    implementation: { description: 'Rx Builder', url: BASE },
    instantiates: ['http://hl7.org/fhir/CapabilityStatement/terminology-server'],
    fhirVersion: '4.0.1',
    format: ['application/fhir+json'],
    extension: [
      // What HL7's tests ask a terminology server to declare about itself.
      ...([['TestVersion', '1.7.0'], ['CodeSystemAsParameter', true]] as const).map(([name, value]) => ({
        url: 'http://hl7.org/fhir/uv/application-feature/StructureDefinition/feature',
        extension: [
          { url: 'definition', valueCanonical: `http://hl7.org/fhir/uv/tx-tests/FeatureDefinition/${name === 'TestVersion' ? 'test-version' : name}` },
          { url: 'value', ...(typeof value === 'boolean' ? { valueBoolean: value } : { valueCode: value }) },
        ],
      })),
      ...systems.map(({ url }) => ({ url: 'http://hl7.org/fhir/StructureDefinition/capabilitystatement-supported-system', valueUri: url })),
    ],
    rest: [
      {
        mode: 'server',
        security: { cors: true, description: 'Open to everyone over HTTPS.' },
        resource: Object.keys(listed).map((type) => ({
          type,
          interaction: [{ code: 'read' as const }, { code: 'search-type' as const }],
          searchParam: SEARCH.map((name) => ({ name, type: name === 'url' ? ('uri' as const) : name === 'name' || name === 'title' ? ('string' as const) : ('token' as const) })),
          operation: OPERATIONS[type]!.map((name) => ({ name, definition: definition(`${type}-${name}`) })),
        })) as NonNullable<CapabilityStatement['rest']>[number]['resource'],
        interaction: [{ code: 'batch' }],
      },
    ],
  });
  const terminology = (): TerminologyCapabilities => ({
    resourceType: 'TerminologyCapabilities',
    id: 'rx-builder-terminology',
    url: `${BASE}/metadata?mode=terminology`,
    version: table.version,
    name: 'RxBuilderTerminologyCapabilities',
    title: 'Terminology capabilities of Rx Builder',
    ...kept,
    description: `Built with RxNorm ${table.rxnorm} and CDC CVX ${table.cvx}.`,
    implementation: { description: 'Rx Builder', url: BASE },
    lockedDate: false,
    codeSystem: systems.map(({ url, about }) => ({
      uri: url,
      version: [{ code: about.version, isDefault: true, compositional: false, language: ['en'], ...(about.filter && { filter: about.filter.map(({ code, operator }) => ({ code, op: operator })) }), ...(about.property && { property: about.property.map(({ code }) => code) }) }],
      subsumption: about.url === GENERIC_SYSTEM,
    })),
    expansion: {
      hierarchical: false,
      paging: true,
      incomplete: false,
      parameter: ['url', 'valueSet', 'valueSetVersion', 'filter', 'offset', 'count', 'activeOnly', 'includeDesignations', 'property', 'exclude-system', 'system-version', 'check-system-version', 'force-system-version'].map((name) => ({ name, ...(name === 'count' && { documentation: `At most ${LARGEST_PAGE}.` }) })),
      textFilter: 'Every word has to begin a word of the display, the brand, a designation or the code, in any order.',
    },
    codeSearch: 'all',
    validateCode: { translations: false },
    translation: { needsMap: false },
  });

  /** Nothing of one request is seen by the next. */
  function forget() {
    extra = { systems: [], sets: [] };
    versions = { fallback: new Map(), force: new Map(), check: new Map() };
    missing = undefined;
    preferred = new Map();
    usedSets = new Set();
  }

  /** What is sent in is written out again in answers, which a very deep resource would not survive. */
  function shallow(body: unknown) {
    const next: [unknown, number][] = [[body, 0]];
    while (next.length) {
      const [value, depth] = next.pop()!;
      if (!value || typeof value !== 'object') continue;
      if (depth > DEEPEST) throw new Refusal(422, 'too-costly', 'The body is nested too deeply.', 'too-costly');
      for (const one of Object.values(value)) next.push([one, depth + 1]);
    }
  }

  function route({ method, path, query, body }: Asked): Answer {
    forget();
    shallow(body);
    const steps = path.split('/').filter(Boolean);
    const [type = '', second = '', third] = steps;
    const ok = (resource: Resource): Answer => ({ status: 200, body: resource });
    const post = method === 'POST';
    if (!post && method !== 'GET' && method !== 'HEAD') throw new Refusal(405, 'not-supported', 'This service only answers questions. Nothing can be written to it.');
    if (!steps.length && post) return ok(batch(body));
    if (type === '$versions' && steps.length === 1) return ok({ resourceType: 'Parameters', parameter: [{ name: 'version', valueCode: '4.0' }, { name: 'default', valueCode: '4.0' }] } as Parameters);
    if (type === 'metadata' && steps.length === 1 && !post) return ok(query.get('mode') === 'terminology' ? terminology() : capability());
    if (!Object.hasOwn(listed, type) || steps.length > 3) throw new Refusal(404, 'not-supported', `There is no ${path || '/'} here. ${BASE}/metadata says what there is.`);
    const operation = second.startsWith('$') ? second : third;
    const id = second.startsWith('$') ? undefined : second;
    if (operation?.startsWith('$')) {
      const given = new Given({ method, path, query, body: post ? body : undefined });
      settle(given);
      bring(given.resources('tx-resource'));
      switch (`${type}${operation}`) {
        case 'CodeSystem$lookup':
          if (id === undefined) return ok(lookup(given));
          break;
        case 'CodeSystem$subsumes':
          if (id === undefined) return ok(subsumes(given));
          break;
        case 'CodeSystem$validate-code': {
          const own = id === undefined ? undefined : systems.find((one) => one.about.id === id);
          if (id !== undefined && !own) throw absent(`CodeSystem/${id} is not known`);
          return ok(validate(given, undefined, own?.url));
        }
        case 'ValueSet$expand':
          return ok(expand(given, id));
        case 'ValueSet$validate-code': {
          return ok(validate(given, chosen(given, id)));
        }
        case 'ConceptMap$translate':
          return ok(translate(given, id));
      }
      throw new Refusal(404, 'not-supported', `The operation ${operation} is not supported on ${type}${id ? ` ${id}` : ''}.`);
    }
    if (second === '_search' && post) return ok(search(type, query));
    if (post || third !== undefined) throw new Refusal(405, 'not-supported', 'This service only answers questions. Nothing can be written to it.');
    return second ? read(type, second, query) : ok(search(type, query));
  }

  function batch(body: unknown): Bundle {
    const { resourceType, type, entry = [] } = (body ?? {}) as Bundle;
    if (resourceType !== 'Bundle' || type !== 'batch' || !Array.isArray(entry)) throw invalid('Only a Bundle of the type batch can be sent here.');
    if (entry.length > LARGEST_BATCH) throw new Refusal(422, 'too-costly', `A batch may have ${LARGEST_BATCH} entries at most.`, 'too-costly');
    return {
      resourceType: 'Bundle',
      type: 'batch-response',
      entry: entry.map((one): BundleEntry => {
        let answer: Answer;
        try {
          const url = new URL(one?.request?.url ?? '', `${BASE}/`);
          if (!url.pathname.startsWith('/fhir/') || url.pathname === '/fhir/') throw invalid('An entry needs a request with a url of this service.');
          answer = respond({ method: one.request!.method, path: decode(url.pathname.slice('/fhir'.length)), query: url.searchParams, body: one.resource });
        } catch (error) {
          answer = refused(error);
        }
        return { ...(answer.status === 200 && { resource: answer.body as BundleEntry['resource'] }), response: { status: String(answer.status), ...(answer.status !== 200 && answer.body && { outcome: answer.body as BundleEntry['resource'] }) } };
      }),
    };
  }

  const refused = (error: unknown, sent = true): Answer => {
    if (error instanceof Refusal) return { status: error.status, body: outcome(error.issue) };
    // A definition that was sent in may have any shape.
    if (sent && error instanceof TypeError) return { status: 400, body: outcome({ severity: 'error', code: 'invalid', diagnostics: 'The request could not be understood.' }) };
    throw error;
  };
  function respond(asked: Asked): Answer {
    try {
      return route(asked);
    } catch (error) {
      return refused(error, asked.body !== undefined);
    }
  }
  /** One request from outside, with all that is in it. */
  const answer = (asked: Asked): Answer => {
    work = 0;
    return respond(asked);
  };
  return { respond: answer, whole, version: table.version };
}

export const decode = (path: string) => {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
};
/** FHIR does not allow empty lists. */
const some = <T,>(list: T[]): T[] | undefined => (list.length ? list : undefined);
const uuid = () => globalThis.crypto.randomUUID();
export type Service = ReturnType<typeof service>;
