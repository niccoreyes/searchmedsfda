/** Live questions to the terminology servers. Nothing is kept: every answer is as current as the server. */
const EXPAND = '/ValueSet/$expand';
/** In the order they are asked. The second is the public server of CSIRO in Australia, with the international edition of SNOMED CT. */
export const SERVERS = [
  { base: 'https://tx.fhirlab.net/fhir', edition: 'http://snomed.info/sct' },
  { base: 'https://tx.ontoserver.csiro.au/fhir', edition: 'http://snomed.info/sct/900000000000207008' },
];
/** For each server, so that the next one still gets its turn. */
const PATIENCE = 4500;
/** A server that did not answer is left alone this long. */
const REST = 10 * 60_000;
const restsUntil = new Map<string, number>();

export interface Concept {
  label: string;
  /** Every name in lower case, the label included. */
  names: string[];
}

/** Concepts that match a SNOMED CT expression (ECL). Rejects when no server gives a usable answer. */
export type Ask = (expression: string, count?: number) => Promise<Concept[]>;

async function askOne({ base, edition }: (typeof SERVERS)[number], signal: AbortSignal, expression: string, count: number): Promise<Concept[]> {
  const query = new URLSearchParams({ url: `${edition}?fhir_vs=ecl/${expression}`, count: String(count), includeDesignations: 'true' });
  const own = new AbortController();
  const stop = () => own.abort();
  const timer = setTimeout(stop, PATIENCE);
  signal.addEventListener('abort', stop);
  try {
    const response = await fetch(`${base}${EXPAND}?${query}`, { cache: 'no-store', signal: own.signal, headers: { Accept: 'application/fhir+json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { expansion } = (await response.json()) as { expansion?: { contains?: { display: string; designation?: { value: string }[] }[] } };
    if (!expansion) throw new Error('No expansion');
    return (expansion.contains ?? []).map(({ display, designation = [] }) => ({
      label: display,
      names: [display, ...designation.map((d) => d.value)].map((name) => name.toLowerCase()),
    }));
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

export const askServer = (signal: AbortSignal): Ask => async (expression, count = 200) => {
  const awake = SERVERS.filter(({ base }) => (restsUntil.get(base) ?? 0) <= Date.now());
  let last: unknown;
  // When all of them rest, all are asked: one may be back.
  for (const server of awake.length ? awake : SERVERS) {
    if (signal.aborted) break;
    try {
      const found = await askOne(server, signal, expression, count);
      restsUntil.delete(server.base);
      return found;
    } catch (error) {
      last = error;
      if (!signal.aborted) restsUntil.set(server.base, Date.now() + REST);
    }
  }
  throw last ?? new Error('Stopped');
};
