/** What a record system knows this app as. Public, so nothing secret may ever stand here. */
export interface Server {
  /** Its FHIR address, without a slash at the end. */
  iss: string;
  clientId: string;
}

/** The page whose security policy lets it reach a record server. It is also where the server sends the browser back to. */
export const PAGE = '/ehr.html';

export const isOver = ({ expires }: { expires?: number }) => expires !== undefined && Date.now() >= expires;

/** The client id asked for where the record system lets the app choose one. */
export const USUAL_CLIENT_ID = 'rx-builder';

/** Record systems that may open the app without a question. Everyone else is asked about once. */
export const KNOWN: (Server & { name: string })[] = [
  { iss: 'https://aidbox.fhirlab.net/fhir', name: 'FHIRLab (Beda EMR)', clientId: 'rx-builder-dev' },
];

/**
 * A public test server with made-up patients, for trying it without a record system: SMART App Launcher of
 * SMART Health IT, as a doctor who signs in and picks a patient. The options are in the address.
 */
export const DEMO: Server & { name: string } = {
  iss: 'https://launch.smarthealthit.org/v/r4/sim/WzIsIiIsIiIsIkFVVE8iLDAsMCwwLCIiLCIiLCIiLCIiLCIiLCIiLDAsMV0/fhir',
  name: 'SMART Health IT demo',
  clientId: 'rx-builder',
};
/** By where it goes, so that an address typed by hand is protected in the same way. */
export const isDemo = ({ iss }: { iss: string }) => /(^|\.)smarthealthit\.org\.?$/i.test(new URL(iss).hostname);

/** Shown wherever something of the demo could be typed or sent. */
export const DEMO_WARNING = 'This is a public test server. Anyone can read what you send. Do not enter real patient details.';

export const DEMO_OVER = 'The demo has ended. Your own form is back, as you left it.';

/** A FHIR address in one form, or nothing when it cannot be one. Only encrypted connections count. */
export function serverAddress(text: string): string | undefined {
  let address = text.trim();
  try {
    // Some record systems encode the address twice.
    if (/^https?%3A/i.test(address)) address = decodeURIComponent(address);
    if (!/^[a-z][a-z\d+.-]*:/i.test(address) || /^[^/:]+:\d/.test(address)) address = `https://${address}`;
    const url = new URL(address);
    if (url.protocol !== 'https:' || !/^[a-z\d.-]+$/.test(url.hostname) || url.username || url.password || url.search || url.hash) return undefined;
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}

export const serverName = (iss: string) => [...KNOWN, DEMO].find((server) => server.iss === iss)?.name ?? new URL(iss).host;
