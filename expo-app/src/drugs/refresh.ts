import type { CodeSystem, CodeSystemConcept } from 'fhir/r4';

import { compareVersions, encodePack, type Drug } from './pack';

const CODE_SYSTEM = 'https://tx.fhirlab.net/fhir/CodeSystem/TestPHFDACPRCS';
/** Canonical URL of the drug code system, used when coding a medication. */
export const DRUG_SYSTEM = 'https://thomasreyes.vercel.app/ph-fda';

export type RefreshOutcome =
  | { status: 'current'; version: string }
  | { status: 'updated'; version: string; packText: string };

async function getCodeSystem(query: string, timeout: number): Promise<CodeSystem> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(CODE_SYSTEM + query, {
      headers: { Accept: 'application/fhir+json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Drug list server answered ${response.status}`);
    const body = (await response.json()) as CodeSystem;
    if (body.resourceType !== 'CodeSystem' || !body.version) throw new Error('Not a CodeSystem');
    return body;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks the server for its version and downloads the full list only when that is newer.
 * Throws on any failure, so the caller keeps the list it already has.
 */
export async function refreshDrugs(currentVersion: string, onNewer?: () => void): Promise<RefreshOutcome> {
  // The answer is small (under 2 KB, about 4 seconds when measured); a silent server is given up on soon.
  const summary = await getCodeSystem('?_summary=true', 10_000);
  if (compareVersions(summary.version!, currentVersion) <= 0) {
    return { status: 'current', version: currentVersion };
  }
  onNewer?.();
  // The server took almost two minutes to send the full list when measured.
  const full = await getCodeSystem('', 300_000);
  const drugs = drugsFromCodeSystem(full);
  return {
    status: 'updated',
    version: full.version!,
    packText: encodePack(full.version!, drugs),
  };
}

export function drugsFromCodeSystem(codeSystem: CodeSystem): Drug[] {
  const top = codeSystem.concept ?? [];
  const concepts = top.length === 1 && top[0]!.concept ? top[0]!.concept : top;
  // The published count includes the single parent concept.
  const received = concepts.length + (concepts === top ? 0 : 1);
  if (!concepts.length || (codeSystem.count !== undefined && codeSystem.count !== received)) {
    throw new Error(`Incomplete drug list: ${received} of ${codeSystem.count} entries`);
  }
  // As today: a nameless entry is left out, and one without a generic name goes by its brand.
  return concepts
    .map(drugFromConcept)
    .filter((drug) => drug.generic || drug.brand)
    .map((drug) => (drug.generic ? drug : { ...drug, generic: drug.brand }));
}

function drugFromConcept(concept: CodeSystemConcept): Drug {
  const property = (code: string) =>
    concept.property?.find((p) => p.code === code)?.valueString ?? '';
  return {
    reg: concept.code,
    brand: concept.display ?? '',
    generic: property('genericName'),
    strength: property('dosageStrength'),
    form: property('dosageForm'),
    classification: property('classification'),
    category: property('pharmacologicCategory'),
    manufacturer: property('manufacturer'),
    expiry: property('expiryDate'),
  };
}
