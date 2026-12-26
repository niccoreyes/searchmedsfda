import type { Bundle, OperationOutcome, Patient } from 'fhir/r4';

import type { Server } from './address';
import { isOver, PAGE, serverName } from './address';
import type { Prescription } from '../prescription';
import type { Connection } from './connection.web';
import { whyNotToSend } from './guard';
import { found, lookFor, orderBundle, readOutcomes, reasonOf, refusal, type Order, type Outcome } from './orders';
import { wantedScopes } from './scopes';

/** SMART App Launch 2.2 as a public client: authorization code with PKCE, in the same window. */

export const redirectAddress = () => location.origin + PAGE;

const TRIP = 'rx-smart-trip';
const TIMEOUT = 20_000;

/** What has to survive the visit to the sign-in page. Used once. */
interface Trip extends Server {
  state: string;
  verifier: string;
  tokenUrl: string;
  issuer: string;
  fromRecord: boolean;
}

export interface Access extends Server {
  name: string;
  token: string;
  scope: string;
  /** In milliseconds. Nothing when the server did not say. */
  expires?: number;
  patientId: string;
  encounterId?: string;
}

/** Its message can be shown as it is. */
export class RecordError extends Error {
  constructor(message: string, readonly kind: 'refused' | 'ended' | 'silent' = 'refused') {
    super(message);
  }
}

/** Never follows a redirect: codes, tokens and patients go to the address they were meant for, or nowhere. */
async function ask(url: string, name: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', ...init, signal: AbortSignal.timeout(TIMEOUT) });
  } catch {
    throw new RecordError(`${name} did not answer. Check the address and the connection. The server must also allow this app (CORS).`, 'silent');
  }
}
const json = <T,>(response: Response): Promise<T | undefined> => response.json().catch(() => undefined);

interface Discovered {
  authorization_endpoint?: string;
  token_endpoint?: string;
  issuer?: string;
  capabilities?: string[];
  code_challenge_methods_supported?: string[];
}

const secure = (address: unknown): address is string => typeof address === 'string' && URL.canParse(address) && new URL(address).protocol === 'https:';

const base64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

export interface Way {
  /** From a record system that opened the app, with `aud` as it wrote its own address. */
  launch?: { code: string; aud: string };
  /** The sign-in page's host, once the doctor agreed that it is another than the server's. */
  signInAt?: string;
}

/**
 * Goes to the server's sign-in page. A false server could send the doctor to the real one's page and
 * have the access handed to itself, so a page on another host is given back to ask about first.
 */
export async function signIn({ iss, clientId }: Server, { launch, signInAt }: Way, trusted: boolean, stillWanted: () => boolean): Promise<string | undefined> {
  const name = serverName(iss);
  const response = await ask(`${iss}/.well-known/smart-configuration`, name, { headers: { Accept: 'application/json' } });
  const says = response.ok ? await json<Discovered>(response) : undefined;
  if (!secure(says?.authorization_endpoint) || !secure(says.token_endpoint)) {
    throw new RecordError(`${name} does not say how to sign in with SMART on FHIR. Check the address.`);
  }
  const page = new URL(says.authorization_endpoint);
  if (page.origin !== new URL(says.token_endpoint).origin) throw new RecordError(`${name} splits its sign-in over two addresses, which is not safe to follow.`);
  if (!trusted && page.origin !== new URL(iss).origin && page.host !== signInAt) return page.host;
  const methods = says.code_challenge_methods_supported;
  if (methods && !methods.includes('S256')) throw new RecordError(`${name} does not offer the safe sign-in this app needs (PKCE with S256).`);

  const trip: Trip = { iss, clientId, state: random(), verifier: random(), tokenUrl: says.token_endpoint, issuer: says.issuer ?? '', fromRecord: Boolean(launch) };
  const wanted = {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectAddress(),
    scope: wantedScopes(says.capabilities ?? [], Boolean(launch)),
    state: trip.state,
    aud: launch?.aud ?? iss,
    code_challenge: base64Url(await sha256(trip.verifier)),
    code_challenge_method: 'S256',
    ...(launch && { launch: launch.code }),
  };
  for (const [key, value] of Object.entries(wanted)) page.searchParams.set(key, value);
  if (!stillWanted()) return;
  sessionStorage.setItem(TRIP, JSON.stringify(trip));
  location.replace(page);
}

/** Takes the answer of the sign-in page, if it belongs to a sign-in that began in this tab. */
export function takeTrip(answer: URLSearchParams): Trip | undefined {
  const kept = sessionStorage.getItem(TRIP);
  sessionStorage.removeItem(TRIP);
  const trip = kept ? (JSON.parse(kept) as Trip) : undefined;
  const from = answer.get('iss');
  return trip && trip.state === answer.get('state') && (!from || !trip.issuer || from === trip.issuer) ? trip : undefined;
}

interface TokenAnswer {
  access_token?: string;
  token_type?: string;
  expires_in?: number | string;
  scope?: string;
  patient?: string;
  encounter?: string;
}

const isId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9\-.]{1,64}$/.test(value);

export async function finishSignIn(trip: Trip, answer: URLSearchParams): Promise<Access> {
  const { iss, clientId } = trip;
  const name = serverName(iss);
  const code = answer.get('code');
  if (!code) {
    const error = answer.get('error') ?? '';
    if (error === 'access_denied') throw new RecordError(`Access was not allowed on ${name}. Nothing was read or sent.`);
    throw new RecordError(`${name} refused the sign-in: ${(answer.get('error_description') || error || 'no reason given').slice(0, 200)}`);
  }
  const response = await ask(trip.tokenUrl, name, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectAddress(), client_id: clientId, code_verifier: trip.verifier }).toString(),
  });
  const given = response.ok ? await json<TokenAnswer>(response) : undefined;
  if (!given?.access_token || given.token_type?.toLowerCase() !== 'bearer') throw new RecordError(`${name} did not finish the sign-in. Connect again.`);
  if (!isId(given.patient)) throw new RecordError(`${name} did not say which patient this is for. ${trip.fromRecord ? 'Open Rx Builder from a patient’s record.' : 'Connect again and choose a patient there.'}`);
  const seconds = Number(given.expires_in);
  return {
    iss,
    clientId,
    name,
    token: given.access_token,
    scope: given.scope ?? '',
    patientId: given.patient,
    ...(seconds > 0 && { expires: Date.now() + seconds * 1000 }),
    ...(isId(given.encounter) && { encounterId: given.encounter }),
  };
}

const ended = (name: string) => new RecordError(`The connection to ${name} has ended.`, 'ended');

function call(access: Access, path: string, init?: RequestInit) {
  if (isOver(access)) throw ended(access.name);
  return ask(access.iss + path, access.name, { ...init, headers: { Accept: 'application/fhir+json', Authorization: `Bearer ${access.token}`, ...init?.headers } });
}

export async function fetchPatient(access: Access): Promise<Patient> {
  const response = await call(access, `/Patient/${access.patientId}`);
  const patient = await json<Patient>(response);
  if (!response.ok) throw new RecordError(`${access.name} did not give the patient’s details. ${refusal(response.status)}`);
  if (patient?.resourceType !== 'Patient' || patient.id !== access.patientId) throw new RecordError(`${access.name} answered with another record than the patient’s.`);
  return patient;
}

/** The orders the record has already. Not every server heeds the condition that stops a second copy, so it is asked first. */
async function there(access: Access, orders: Order[]): Promise<Set<string>> {
  const answers = await Promise.all(
    lookFor(orders, access.patientId).map(async (path) => {
      const response = await call(access, path);
      if (response.status === 401) throw ended(access.name);
      return response.ok ? found(await json<Bundle>(response), orders, access.patientId) : [];
    }),
  );
  return new Set(answers.flat());
}

/** One outcome for each order, in the same order. Throws only when the connection has ended before anything was taken. */
export async function sendOrders(access: Connection, rx: Prescription, orders: Order[]): Promise<Outcome[]> {
  const why = whyNotToSend(access, rx, orders);
  if (why) throw new RecordError(why);
  let known: Set<string>;
  try {
    known = await there(access, orders);
  } catch (error) {
    if (error instanceof RecordError && error.kind === 'silent') return orders.map(() => ({ state: 'unknown', reason: `${access.name} did not answer.` }));
    throw error;
  }
  const missing = orders.filter(({ key }) => !known.has(key));
  const written = missing.length ? await write(access, missing) : [];
  return orders.map((order) => (known.has(order.key) ? { state: 'there' } : written[missing.indexOf(order)]!));
}

async function write(access: Access, orders: Order[]): Promise<Outcome[]> {
  const all = (outcome: Outcome) => orders.map(() => outcome);
  let response: Response;
  try {
    response = await call(access, '', { method: 'POST', headers: { 'Content-Type': 'application/fhir+json' }, body: JSON.stringify(orderBundle(orders)) });
  } catch (error) {
    if (error instanceof RecordError && error.kind === 'silent') return all({ state: 'unknown', reason: `${access.name} did not answer.` });
    throw error;
  }
  if (response.status === 401) throw ended(access.name);
  const answer = await json<Bundle | OperationOutcome>(response);
  if (response.ok) return readOutcomes(orders.length, answer as Bundle | undefined);
  const reason = answer?.resourceType === 'OperationOutcome' ? reasonOf(answer) : '';
  return all(response.status < 500 ? { state: 'refused', reason: reason || refusal(response.status) } : { state: 'unknown', reason: reason || refusal(response.status) });
}

/** An id of our own for a patient of that server, always the same, so that saved prescriptions stay together. */
export async function localPatientId({ iss, patientId }: Pick<Access, 'iss' | 'patientId'>): Promise<string> {
  const bytes = (await sha256(`${iss}/Patient/${patientId}`)).slice(0, 16);
  // Marked as a UUID made from other data (version 8).
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}
