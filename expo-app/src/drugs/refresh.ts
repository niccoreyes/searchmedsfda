import { HOME } from './home';
import { compareVersions, Pack } from './pack';

/** Canonical URL of the drug code system, used when coding a medication. */
export const DRUG_SYSTEM = 'https://thomasreyes.vercel.app/ph-fda';

/** What `scripts/build-drug-data.mts` puts on the website. The same list is there as FHIR too, which is forty times as large to read. */
export interface LatestList {
  version: string;
  count: number;
}
const FOLDER = `${HOME}/drugs`;

export type RefreshOutcome =
  | { status: 'current'; version: string }
  | { status: 'updated'; version: string; packText: string };

async function get<T>(file: string, timeout: number, read: (response: Response) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`${FOLDER}/${file}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`Drug list server answered ${response.status}`);
    return await read(response);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks our website for the version of its list and downloads the list only when that is newer.
 * Throws on any failure, so the caller keeps the list it already has.
 */
export async function refreshDrugs(currentVersion: string, onNewer?: () => void): Promise<RefreshOutcome> {
  // A silent server is given up on soon.
  const { version, count } = await get('latest.json', 10_000, (response) => response.json() as Promise<LatestList>);
  if (!/^[\d.]+$/.test(version) || !Number.isInteger(count)) throw new Error('Not the version of a drug list');
  if (compareVersions(version, currentVersion) <= 0) return { status: 'current', version: currentVersion };
  onNewer?.();
  const packText = await get(`${version}.pack`, 300_000, (response) => response.text());
  const { header } = new Pack(packText);
  if (header.version !== version || header.count !== count || !count) throw new Error(`Incomplete drug list: ${header.count} of ${count} entries`);
  return { status: 'updated', version, packText };
}
