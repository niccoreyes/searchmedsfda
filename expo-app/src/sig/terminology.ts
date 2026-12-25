/** Live questions to the terminology server. Nothing is kept: every answer is as current as the server. */
const EXPAND = 'https://tx.fhirlab.net/fhir/ValueSet/$expand';
const PATIENCE = 8000;

export interface Concept {
  label: string;
  /** Every name in lower case, the label included. */
  names: string[];
}

/** Concepts that match a SNOMED CT expression (ECL). Rejects when the server gives no usable answer. */
export type Ask = (expression: string, count?: number) => Promise<Concept[]>;

export const askServer = (signal: AbortSignal): Ask => async (expression, count = 200) => {
  const query = new URLSearchParams({
    url: `http://snomed.info/sct?fhir_vs=ecl/${expression}`,
    count: String(count),
    includeDesignations: 'true',
  });
  const own = new AbortController();
  const stop = () => own.abort();
  const timer = setTimeout(stop, PATIENCE);
  signal.addEventListener('abort', stop);
  try {
    const response = await fetch(`${EXPAND}?${query}`, { cache: 'no-store', signal: own.signal, headers: { Accept: 'application/fhir+json' } });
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
};
