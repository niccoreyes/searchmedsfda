import type { Bundle, MedicationRequest, OperationOutcome, Patient, ServiceRequest } from 'fhir/r4';

import type { Server } from './address';
import { resolveClinician, type Clinician } from './clinician';
import { isDemo, isOver, serverName } from './address';
import type { Prescription } from '../prescription';
import type { Connection } from './held';
import { whyNotToSend } from './guard';
import { canReplace, found, lookFor, type Order, orderBundle, type Outcome, readOutcomes, reasonOf, refusal, saysItReplaces, saysItTakesMedication } from './orders';
import { randomBytes, redirectAddress, sha256, SILENT } from './platform';
import { newerGranted, offeredBy, wantedScopes, type NewerType, maySearch, mayUpdate } from './scopes';

/** SMART App Launch 2.2 as a public client: authorization code with PKCE. */

const TIMEOUT = 20_000;

/** What has to survive the visit to the sign-in page. Used once. */
export interface Trip extends Server {
  state: string;
  verifier: string;
  tokenUrl: string;
  issuer: string;
  fromRecord: boolean;
  identity?: { nonce: string; keys: string };
}

export interface Access extends Server {
  name: string;
  token: string;
  scope: string;
  /** In milliseconds. Nothing when the server did not say. */
  expires?: number;
  patientId: string;
  encounterId?: string;
  clinician?: Clinician;
  /** Newer kinds of resources that it takes. Without them it gets what it always got. */
  offers?: NewerType[];
  /** It gave a newer scope and then did not say whether it takes those. */
  unclear?: boolean;
}

/** Its message can be shown as it is. */
export class RecordError extends Error {
  constructor(message: string, readonly kind: 'refused' | 'ended' | 'silent' = 'refused') {
    super(message);
  }
}

interface Answer {
  ok: boolean;
  status: number;
  text: string;
}

/** Never follows a redirect: codes, tokens and patients go to the address they were meant for, or nowhere. */
async function ask(url: string, name: string, init: RequestInit = {}): Promise<Answer> {
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), TIMEOUT);
  try {
    const response = await fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', ...init, signal: late.signal });
    // Read here, so that an answer that stops halfway counts as none.
    const text = await response.text();
    return { ok: response.ok, status: response.status, text };
  } catch {
    throw new RecordError(`${name} did not answer. ${SILENT}`, 'silent');
  } finally {
    clearTimeout(timer);
  }
}
function json<T>({ text }: Answer): T | undefined {
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}

interface Discovered {
  authorization_endpoint?: string;
  token_endpoint?: string;
  issuer?: string;
  capabilities?: string[];
  scopes_supported?: string[];
  jwks_uri?: string;
  code_challenge_methods_supported?: string[];
}

const secure = (address: unknown): address is string => typeof address === 'string' && URL.canParse(address) && new URL(address).protocol === 'https:';

const base64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64Url(randomBytes(32));

export interface Way {
  /** From a record system that opened the app, with `aud` as it wrote its own address. */
  launch?: { code: string; aud: string };
  /** The sign-in page's host, once the doctor agreed that it is another than the server's. */
  signInAt?: string;
}

/**
 * Finds the server's sign-in page. A false server could send the doctor to the real one's page and
 * have the access handed to itself, so a page on another host is given back to ask about first.
 */
export async function prepareSignIn({ iss, clientId }: Server, { launch, signInAt }: Way, trusted: boolean): Promise<{ other: string } | { page: string; trip: Trip }> {
  const name = serverName(iss);
  const response = await ask(`${iss}/.well-known/smart-configuration`, name, { headers: { Accept: 'application/json' } });
  const says = response.ok ? json<Discovered>(response) : undefined;
  if (!secure(says?.authorization_endpoint) || !secure(says.token_endpoint)) {
    throw new RecordError(`${name} does not say how to sign in with SMART on FHIR. Check the address.`);
  }
  const page = new URL(says.authorization_endpoint);
  if (page.origin !== new URL(says.token_endpoint).origin) throw new RecordError(`${name} splits its sign-in over two addresses, which is not safe to follow.`);
  if (!trusted && page.origin !== new URL(iss).origin && page.host !== signInAt) return { other: page.host };
  const methods = says.code_challenge_methods_supported;
  if (methods && !methods.includes('S256')) throw new RecordError(`${name} does not offer the safe sign-in this app needs (PKCE with S256).`);

  const trip: Trip = { iss, clientId, state: random(), verifier: random(), tokenUrl: says.token_endpoint, issuer: says.issuer ?? '', fromRecord: Boolean(launch) };
  const identity = says.capabilities?.includes('sso-openid-connect') || ['openid', 'fhirUser'].every(scope => says.scopes_supported?.includes(scope));
  if (launch && identity && !isDemo(trip)) {
    if (![trip.issuer, says.jwks_uri].every(url => secure(url) && new URL(url).origin === page.origin))
      throw new RecordError('The record did not provide trusted sign-in and key addresses.');
    trip.identity = { nonce: random(), keys: says.jwks_uri! };
  }
  const wanted = {
    ...(trip.identity && { nonce: trip.identity.nonce }),
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectAddress(),
    scope: wantedScopes(says.capabilities ?? [], Boolean(launch), !!trip.identity, says.scopes_supported),
    state: trip.state,
    aud: launch?.aud ?? iss,
    code_challenge: base64Url(await sha256(trip.verifier)),
    code_challenge_method: 'S256',
    ...(launch && { launch: launch.code }),
  };
  for (const [key, value] of Object.entries(wanted)) page.searchParams.set(key, value);
  return { page: page.toString(), trip };
}

/** Whether the answer of the sign-in page belongs to the sign-in that began here. */
export function isAnswerTo(trip: Trip, answer: URLSearchParams): boolean {
  const from = answer.get('iss');
  return trip.state === answer.get('state') && (!from || !trip.issuer || from === trip.issuer);
}

interface TokenAnswer {
  id_token?: string;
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
  const given = response.ok ? json<TokenAnswer>(response) : undefined;
  if (!given?.access_token || given.token_type?.toLowerCase() !== 'bearer') throw new RecordError(`${name} did not finish the sign-in. Connect again.`);
  if (!isId(given.patient)) throw new RecordError(`${name} did not say which patient this is for. ${trip.fromRecord ? 'Open Rx Builder from a patient’s record.' : 'Connect again and choose a patient there.'}`);
  const seconds = Number(given.expires_in);
  const access: Access = {
    iss,
    clientId,
    name,
    token: given.access_token,
    scope: given.scope ?? '',
    patientId: given.patient,
    ...(seconds > 0 && { expires: Date.now() + seconds * 1000 }),
    ...(isId(given.encounter) && { encounterId: given.encounter }),
  };
  if (trip.identity) {
    const granted = given.scope?.split(/\s+/);
    if (granted && !['openid', 'fhirUser'].every(scope => granted.includes(scope)))
      throw new RecordError('Clinician access was denied. Reconnect and allow identity access.');
    try {
      if (!given.id_token) throw Error();
      const keys = await ask(trip.identity.keys, name);
      if (!keys.ok) throw Error();
      const { createLocalJWKSet, jwtVerify } = await import('jose');
      const { payload } = await jwtVerify(given.id_token, createLocalJWKSet(JSON.parse(keys.text)), {
        issuer: trip.issuer, audience: clientId, algorithms: ['RS256', 'ES256'],
        requiredClaims: ['exp', 'iat', 'sub'], maxTokenAge: 600,
        // A device clock that is a little slow must not refuse a sign-in that was just made.
        clockTolerance: 60,
      });
      if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.nonce !== trip.identity.nonce ||
          (payload.azp !== undefined && payload.azp !== clientId) ||
          (Array.isArray(payload.aud) && payload.aud.length !== 1)) throw Error();
      if (payload.at_hash !== undefined && payload.at_hash !== base64Url((await sha256(access.token)).slice(0, 16))) throw Error();
      access.expires = Math.min(access.expires ?? Infinity, payload.exp! * 1000);
      access.clinician = await resolveClinician(iss, payload.fhirUser, async path => {
        const result = await call(access, path);
        if (!result.ok) throw Error();
        return json(result);
      });
    } catch {
      throw new RecordError('Could not verify the signed-in clinician. Reopen the chart or contact the record administrator.');
    }
  }
  const offers = (await offersOf(access)) ?? (await offersOf(access));
  if (!offers) return { ...access, unclear: true };
  return offers.length ? { ...access, offers } : access;
}

/** Asked only where a newer scope was given. Nothing if there was no clear answer: what was sent before in a newer form could then be sent again in the older one. */
async function offersOf(access: Access): Promise<NewerType[] | undefined> {
  if (isDemo(access) || !newerGranted(access.scope).length) return [];
  try {
    const response = await call(access, '/metadata');
    // A server without this address never got anything in a newer form. One that refuses to answer may have.
    if (!response.ok) return [404, 405, 410, 501].includes(response.status) ? [] : undefined;
    const says = json<{ resourceType?: string } & Parameters<typeof offeredBy>[1]>(response);
    return says?.resourceType === 'CapabilityStatement' ? offeredBy(access.scope, says) : undefined;
  } catch {
    return undefined;
  }
}

const ended = (name: string) => new RecordError(`The connection to ${name} has ended.`, 'ended');

function call(access: Access, path: string, init?: RequestInit) {
  if (isOver(access)) throw ended(access.name);
  return ask(access.iss + path, access.name, { ...init, headers: { Accept: 'application/fhir+json', Authorization: `Bearer ${access.token}`, ...init?.headers } });
}

export async function fetchPatient(access: Access): Promise<Patient> {
  const response = await call(access, `/Patient/${access.patientId}`);
  const patient = json<Patient>(response);
  if (!response.ok) throw new RecordError(`${access.name} did not give the patient’s details. ${refusal(response.status)}`);
  if (patient?.resourceType !== 'Patient' || patient.id !== access.patientId) throw new RecordError(`${access.name} answered with another record than the patient’s.`);
  return patient;
}

/**
 * The orders the record has already, and whether they say the same there. Not every server heeds the condition that
 * stops a second copy, so it is asked first. `replacing` are the kinds for which its answer says that a changed order
 * takes the place of the earlier one. `unread` are the kinds whose search failed, so that nothing is known about them.
 */
export async function lookUp(access: Access, orders: Order[]): Promise<{ known: ReturnType<typeof found>; replacing: Set<string>; unread: Set<string>; medication: Set<string> }> {
  const replacing = new Set<string>();
  const medication = new Set<string>();
  const unread = new Set<string>();
  const answers = await Promise.all(
    lookFor(orders, access.patientId).map(async (path) => {
      const response = await call(access, path);
      if (response.status === 401) throw ended(access.name);
      const kind = path.slice(1, path.indexOf('?'));
      const answer = response.ok ? json<Bundle>(response) : undefined;
      if (answer?.resourceType !== 'Bundle') unread.add(kind);
      if (saysItReplaces(answer)) replacing.add(kind);
      if (saysItTakesMedication(answer)) medication.add(kind);
      return [...found(answer, orders, access.patientId)];
    }),
  );
  // A device is looked for as two kinds. If one of them says something else, that counts.
  const known: ReturnType<typeof found> = new Map();
  for (const [key, state] of answers.flat()) if (known.get(key) !== 'changed') known.set(key, state);
  return { known, replacing, unread, medication };
}

/**
 * One outcome for each order, in the same order. `still` says whether the connection is the one on screen. `replace`
 * names the changed orders that the clinician chose to put in place of the earlier ones; that is only done where the
 * record says it does so. `replacers` are the kinds for which it said that before: where their search fails now, nothing of
 * them is written, because writing would replace. Throws only when the connection
* has ended before anything was taken.
 */
export async function sendOrders(access: Connection, rx: Prescription, orders: Order[], still: () => boolean, confirmed = false, replace: ReadonlySet<string> = new Set(), replacers: ReadonlySet<string> = new Set()): Promise<Outcome[]> {
  if (!still()) throw ended(access.name);
  const why = whyNotToSend(access, rx, orders, confirmed);
  if (why) throw new RecordError(why);
  let looked: Awaited<ReturnType<typeof lookUp>>;
  try {
    looked = await lookUp(access, orders);
  } catch (error) {
    if (error instanceof RecordError && error.kind === 'silent') return orders.map(() => ({ state: 'unknown', reason: `${access.name} did not answer.` }));
    throw error;
  }
  const { known, replacing, unread } = looked;
  // A line that came from the record and is no longer found there under its number: writing it would add a second
  // order beside the first one.
  const second = (order: Order) => rx.loaded?.[order.key] !== undefined && !known.has(order.key);
  const replaces = (order: Order) => known.get(order.key) === 'changed' && canReplace(order) && replacing.has(order.type);
  // What was chosen to be replaced is not written as new either, unless the record still says that it replaces.
  const held = (order: Order) =>
    canReplace(order) &&
    !replacing.has(order.type) &&
    ((unread.has(order.type) && (replace.has(order.key) || replacers.has(order.type))) || (replace.has(order.key) && !known.has(order.key)));
  const missing = orders.filter((order) => !held(order) && !second(order) && (!known.has(order.key) || (replace.has(order.key) && replaces(order))));
  // Locked or disconnected while the server was asked.
  if (missing.length && !still()) throw ended(access.name);
  const written = missing.length ? await compared(access, missing, await write(access, missing, looked.medication)) : [];
  return orders.map((order) => {
    if (held(order)) return { state: 'unknown', reason: `${access.name} could not be checked, so it was not sent.` };
    if (second(order)) return { state: 'refused', reason: `This changes an order that ${access.name} already has, and Rx Builder cannot replace it there. Nothing was added. Change it in ${access.name}.` };
    const at = missing.indexOf(order);
    if (at < 0) return replaces(order) ? { state: 'changed', replaces: true } : { state: known.get(order.key)! };
    const outcome = written[at]!;
    // Answered "already there" about an earlier version: it can still be replaced.
    if (outcome.state === 'changed' && replaces(order)) return { state: 'changed', replaces: true };
    return outcome.state === 'sent' && known.has(order.key) ? { state: 'sent', replaced: true } : outcome;
  });
}

/** "Already there" to a conditional create says nothing about what the order there says, so it is looked up. */
async function compared(access: Access, orders: Order[], outcomes: Outcome[]): Promise<Outcome[]> {
  const claimed = orders.filter((_, at) => outcomes[at]!.state === 'there');
  if (!claimed.length) return outcomes;
  // Something may have been written by now, so a connection that ends here must not hide that.
  const known = await lookUp(access, claimed).then(
    (looked) => looked.known,
    () => new Map() as ReturnType<typeof found>,
  );
  return outcomes.map((outcome, at) => {
    if (outcome.state !== 'there') return outcome;
    const state = known.get(orders[at]!.key);
    return state ? { state } : { state: 'unknown', reason: `${access.name} already has an order with this number and did not show what it says. Check it there.` };
  });
}

async function write(access: Access, orders: Order[], medication: ReadonlySet<string>): Promise<Outcome[]> {
  const all = (outcome: Outcome) => orders.map(() => outcome);
  let response: Answer;
  try {
    response = await call(access, '', { method: 'POST', headers: { 'Content-Type': 'application/fhir+json' }, body: JSON.stringify(orderBundle(orders, medication)) });
  } catch (error) {
    if (error instanceof RecordError && error.kind === 'silent') return all({ state: 'unknown', reason: `${access.name} did not answer.` });
    throw error;
  }
  if (response.status === 401) throw ended(access.name);
  const answer = json<Bundle | OperationOutcome>(response);
  if (response.ok) return readOutcomes(orders.length, answer as Bundle | undefined);
  const reason = answer?.resourceType === 'OperationOutcome' ? reasonOf(answer) : '';
  return all(response.status < 500 ? { state: 'refused', reason: reason || refusal(response.status) } : { state: 'unknown', reason: reason || refusal(response.status) });
}

export const LISTED = ['MedicationRequest', 'ServiceRequest'] as const;
export type Listed = (typeof LISTED)[number];
/** What became of asking for one kind of order. `more`: there are further pages that were not read. */
export type Listing =
  /** `removable`: the permission and the record both allow changing an order of this kind. */
  | { type: Listed; state: 'read'; answers: Bundle[]; more: boolean; removable: boolean }
  /** The record does not offer the search. */
  | { type: Listed; state: 'unsupported' }
  /** The sign-in did not give this app the permission. */
  | { type: Listed; state: 'not-allowed' }
  | { type: Listed; state: 'refused'; reason: string };

/** A record with more pages than this has more than a person would choose from. */
const PAGES = 20;

/** The path of a further page, only if it leads to the same record. The access goes nowhere else. */
export function pageAt(next: string, iss: string): string | undefined {
  if (!URL.canParse(next)) return undefined;
  const address = new URL(next).href;
  return address.startsWith(`${iss}/`) || address.startsWith(`${iss}?`) ? address.slice(iss.length) : undefined;
}

/** What the record says can be done with each kind. Nothing when it gives no statement: then the search itself says. */
async function offered(access: Access): Promise<((type: string, code: string) => boolean) | undefined> {
  const response = await call(access, '/metadata');
  if (response.status === 401) throw ended(access.name);
  const says = response.ok ? json<{ resourceType?: string; rest?: { mode?: string; resource?: { type?: string; interaction?: { code?: string }[] }[] }[] }>(response) : undefined;
  if (says?.resourceType !== 'CapabilityStatement') return undefined;
  const resources = says.rest?.find(({ mode }) => mode === 'server')?.resource ?? [];
  return (type, code) => resources.some((one) => one.type === type && one.interaction?.some((interaction) => interaction.code === code));
}

async function listKind(access: Access, type: Listed, removable: boolean): Promise<Listing> {
  const answers: Bundle[] = [];
  let path: string | undefined = `/${type}?${new URLSearchParams({ patient: access.patientId, status: 'active' })}`;
  while (path !== undefined && answers.length < PAGES) {
    const response: Answer = await call(access, path);
    if (response.status === 401) throw ended(access.name);
    const answer: Bundle | undefined = response.ok ? json<Bundle>(response) : undefined;
    if (answer?.resourceType !== 'Bundle') return { type, state: 'refused', reason: response.ok ? 'The answer was not clear.' : refusal(response.status) };
    answers.push(answer);
    const next: string | undefined = answer.link?.find(({ relation }) => relation === 'next')?.url;
    if (next === undefined) return { type, state: 'read', answers, more: false, removable };
    path = pageAt(next, access.iss);
  }
  return { type, state: 'read', answers, more: true, removable };
}

/** The patient's current orders, kind by kind, so that one that fails does not hide the other. */
export async function listOrders(access: Access): Promise<Listing[]> {
  // No answer about what it can do leaves the searches to say so themselves, and offers no removal.
  const says = await offered(access).catch((error) => {
    if (error instanceof RecordError && error.kind === 'silent') return undefined;
    throw error;
  });
  return Promise.all(
    LISTED.map(async (type): Promise<Listing> => {
      if (!maySearch(access.scope, type)) return { type, state: 'not-allowed' };
      if (says && !says(type, 'search-type')) return { type, state: 'unsupported' };
      try {
        return await listKind(access, type, mayUpdate(access.scope, type) && Boolean(says?.(type, 'update')));
      } catch (error) {
        if (error instanceof RecordError && error.kind === 'silent') return { type, state: 'refused', reason: error.message };
        throw error;
      }
    }),
  );
}

export type RemovableOrder = MedicationRequest | ServiceRequest;

export type Removal =
  | { state: 'removed' }
  /** It is not as it was listed: gone, replaced or done with. The list has to be read again. */
  | { state: 'outdated'; reason: string }
  /** Changed since it was read. Nothing was done; this is what it says now. */
  | { state: 'changed'; now: RemovableOrder }
  | { state: 'refused'; reason: string }
  /** Whether it was removed is not known. The same request can be sent again. */
  | { state: 'unknown' };

const removedStatus = (type: RemovableOrder['resourceType']) => (type === 'MedicationRequest' ? 'cancelled' : 'revoked');

/** Whether there is enough to change this order without writing over a newer version of it. */
export const canBeRemoved = (order: RemovableOrder) => Boolean(isId(order.id) && order.meta?.versionId);

/**
 * Takes one order out of the current ones: the order as it was read, with only its status changed, on condition that
 * the record still has that version. Never a deletion.
 */
export async function removeOrder(access: Access, order: RemovableOrder): Promise<Removal> {
  const { resourceType, id, meta } = order;
  const path = `/${resourceType}/${id}`;
  const status = removedStatus(resourceType);
  const outdated = (why: string): Removal => ({ state: 'outdated', reason: why });
  const put = async (): Promise<Answer | undefined> => {
    try {
      return await call(access, path, { method: 'PUT', headers: { 'Content-Type': 'application/fhir+json', 'If-Match': `W/"${meta!.versionId}"` }, body: JSON.stringify({ ...order, status }) });
    } catch (error) {
      if (error instanceof RecordError && error.kind === 'silent') return undefined;
      throw error;
    }
  };
  // No answer says nothing about what happened. The same request again is safe, because of its condition.
  const unclear = (answer: Answer | undefined) => !answer || answer.status >= 500;
  let response = await put();
  if (unclear(response)) response = await put();
  if (!response || unclear(response)) return { state: 'unknown' };
  if (response.status === 401) throw ended(access.name);
  const said = json<RemovableOrder | OperationOutcome>(response);
  const reason = said?.resourceType === 'OperationOutcome' ? reasonOf(said) : '';
  if (response.ok) {
    // Some records answer with no content. Any other answer has to show the order as removed.
    if (!response.text.trim()) return { state: 'removed' };
    return said?.resourceType === resourceType && said.id === id && said.status === status ? { state: 'removed' } : { state: 'unknown' };
  }
  if (response.status === 403 || response.status === 405) return { state: 'refused', reason: `${access.name} does not let Rx Builder remove it. Cancel it in ${access.name}.` };
  if (response.status === 404 || response.status === 410) return outdated(`${access.name} no longer has it.`);
  if (response.status === 409) return outdated(reason || `${access.name} has a newer order in its place, or this one is completed.`);
  if (response.status !== 412) return { state: 'refused', reason: `Not removed. ${reason || refusal(response.status)}` };
  // It has another version there. That can be the removal itself, after an answer that was lost.
  try {
    const again = await call(access, path);
    if (again.status === 401) throw ended(access.name);
    const now = again.ok ? json<RemovableOrder>(again) : undefined;
    if (now?.resourceType !== resourceType || now.id !== id || now.subject?.reference !== order.subject?.reference || !canBeRemoved(now)) return outdated('It changed after it was read.');
    if (now.status === status) return { state: 'removed' };
    return now.status === 'active' ? { state: 'changed', now } : outdated(`It is no longer active in ${access.name}.`);
  } catch (error) {
    if (error instanceof RecordError && error.kind === 'silent') return outdated('It changed after it was read.');
    throw error;
  }
}

/** An id of our own for a patient of that server, always the same, so that saved prescriptions stay together. */
export async function localPatientId({ iss, patientId }: Pick<Access, 'iss' | 'patientId'>): Promise<string> {
  const bytes = (await sha256(`${iss}/Patient/${patientId}`)).slice(0, 16);
  // Marked as a UUID made from other data (version 8).
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}
