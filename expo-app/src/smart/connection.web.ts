import { today } from '../dates';
import { draftTrouble, flushDraft, form } from '../form';
import { observable } from '../observable';
import { hideSnackbar, showSnackbar } from '../ui/Snackbar';
import { DEMO_OVER, isDemo, isOver, KNOWN, PAGE, serverAddress, serverName, type Server } from './address';
import type { Trip, Way } from './client';
import { connection, lasting, messageOf, needsAnswer, patientOf, recordSheet, sent, takeDetails, type Connection } from './held';
import { readPatient } from './patient';

export * from './held';

/** Of this tab only, and gone with it: another tab may be open for another patient. */
const KEPT = 'rx-smart-connection';
const TRIP = 'rx-smart-trip';
const PENDING = 'rx-smart-pending';
/** Addresses and public client ids that worked before. Nothing about patients or sign-ins. */
const SERVERS = 'rx-smart-servers';

const onPage = location.pathname === PAGE;

/** Fetched only by those who use it. */
const loadClient = () =>
  import('./client').catch(() => {
    throw new Error('A part of the app could not be loaded. Check the connection and try again.');
  });

/** Read and taken out of the address before anything is drawn, so that no code stays in it or in the history. */
const arrived = onPage ? new URLSearchParams(location.search) : new URLSearchParams();
if (arrived.size) history.replaceState(null, '', PAGE + (location.hash || '#rx'));

function readJson<T>(storage: Storage, key: string): T | undefined {
  try {
    return (JSON.parse(storage.getItem(key) ?? 'null') as T | null) ?? undefined;
  } catch {
    return undefined;
  }
}
const servers = () => readJson<Server[]>(localStorage, SERVERS) ?? [];
const knownServer = (iss: string) => [...servers(), ...KNOWN].find((server) => server.iss === iss);
export const lastServer = () => servers()[0];

function remember({ iss, clientId }: Server) {
  // The next one is asked for a real record again.
  if (isDemo({ iss })) return;
  try {
    localStorage.setItem(SERVERS, JSON.stringify([{ iss, clientId }, ...servers().filter((other) => other.iss !== iss)].slice(0, 5)));
  } catch {
    // Then it is typed again next time.
  }
}

/** Runs once, after the unfinished form is back. */
export const startRecord = () => start().catch((error) => lasting(messageOf(error)));

/** The only server this page can still reach. */
let reached: string | undefined;

/**
 * The page may reach any server until it is known which one is meant. From then on it is this one,
 * until the page is loaded again: a policy added later can only take away.
 */
function reachOnly(...addresses: string[]) {
  const origins = [...new Set(addresses.map((address) => new URL(address).origin))];
  reached = origins[0];
  const policy = document.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = `connect-src 'self' https://tx.fhirlab.net https://tx.ontoserver.csiro.au ${origins.join(' ')}`;
  document.head.append(policy);
}

interface Pending extends Way {
  server: Server;
}

async function start() {
  if (!onPage) {
    // A record system may be given the app's front address. It is passed on to the page that can answer it, as it came.
    const asked = new URLSearchParams(location.search);
    if (asked.has('iss') && asked.has('launch')) return location.replace(PAGE + location.search + location.hash);
    // The connection belongs to the other page. Here nobody would see that it is still there.
    return forget();
  }
  if (arrived.has('state') || arrived.has('code') || arrived.has('error')) return finish();
  if (arrived.has('iss') || arrived.has('launch')) return launch();
  const pending = readJson<Pending>(sessionStorage, PENDING);
  sessionStorage.removeItem(PENDING);
  if (pending) return connect(pending.server, pending);
  const kept = readJson<Connection>(sessionStorage, KEPT);
  if (kept && !isOver(kept)) {
    reachOnly(kept.iss);
    return hold(kept);
  }
  forget();
  // Nothing to do here, so back to the page that cannot reach other servers.
  if (!draftTrouble.get()) location.replace(`/${location.hash}`);
}

async function launch() {
  forget();
  const aud = arrived.get('iss') ?? '';
  const code = arrived.get('launch');
  const iss = serverAddress(aud);
  if (!iss || !code) return lasting('The record system did not say enough to open Rx Builder. Open it again from the patient’s record.');
  const known = knownServer(iss);
  // What the server expects back is its address as it wrote it, apart from encoding it twice.
  const details = { code, aud: /^https?%3A/i.test(aud) ? decodeURIComponent(aud) : aud };
  if (known) return connect(known, { launch: details });
  recordSheet.set({ kind: 'connect', iss, clientId: '', launch: details });
}

let attempt = 0;
let waiting = false;

function showWaiting(iss: string) {
  waiting = true;
  const stop = () => {
    waiting = false;
    attempt++;
  };
  showSnackbar({ text: `Connecting to ${serverName(iss)}…`, stays: true, action: { title: 'Cancel', onPress: stop }, onClose: stop });
}
function hideWaiting() {
  if (waiting) hideSnackbar();
  waiting = false;
}

/** Leaves for the server's sign-in page. A failure comes back to the sheet it was asked in. */
export async function connect({ iss, clientId }: Server, { launch, signInAt }: Way = {}) {
  const server = { iss, clientId };
  if (!keepsForm()) return;
  recordSheet.set(undefined);
  if (!onPage || (reached && reached !== new URL(iss).origin)) {
    sessionStorage.setItem(PENDING, JSON.stringify({ server, launch, signInAt } satisfies Pending));
    if (onPage) location.reload();
    else location.assign(PAGE + location.hash);
    return;
  }
  if (!reached) reachOnly(iss);
  const mine = ++attempt;
  forget();
  showWaiting(iss);
  try {
    const found = await (await loadClient()).prepareSignIn(server, { launch, signInAt }, knownServer(iss) !== undefined);
    if (mine !== attempt) return;
    if ('trip' in found) {
      sessionStorage.setItem(TRIP, JSON.stringify(found.trip));
      return location.replace(found.page);
    }
    hideWaiting();
    recordSheet.set({ kind: 'connect', ...server, ...(launch && { launch }), signInAt: found.other });
  } catch (error) {
    if (mine !== attempt) return;
    hideWaiting();
    recordSheet.set({ kind: 'connect', ...server, ...(launch && { launch }), error: messageOf(error) });
  }
}

async function finish() {
  forget();
  const { isAnswerTo, finishSignIn, fetchPatient, localPatientId } = await loadClient();
  // Used once.
  const trip = readJson<Trip>(sessionStorage, TRIP);
  sessionStorage.removeItem(TRIP);
  if (!trip || !isAnswerTo(trip, arrived)) return lasting('This sign-in did not begin in this tab, so it was ignored. Connect again.');
  reachOnly(trip.iss, trip.tokenUrl);
  showWaiting(trip.iss);
  const mine = ++attempt;
  try {
    const access = await finishSignIn(trip, arrived);
    const patient = readPatient(await fetchPatient(access), today());
    const localId = await localPatientId(access);
    if (mine !== attempt) return;
    remember(trip);
    hideWaiting();
    const record = { ...access, patient, localId };
    hold(record);
    if (!isDemo(trip) && needsAnswer(form.get(), record)) recordSheet.set({ kind: 'patient' });
    else takeDetails(record);
  } catch (error) {
    if (mine !== attempt) return;
    hideWaiting();
    if (trip.fromRecord) return lasting(messageOf(error));
    recordSheet.set({ kind: 'connect', iss: trip.iss, clientId: trip.clientId, error: messageOf(error) });
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;

function hold(next: Connection) {
  connection.set(next);
  if (isDemo(next)) form.startDemo(patientOf(next));
  try {
    sessionStorage.setItem(KEPT, JSON.stringify(next));
  } catch {
    // Then it lasts until the page is loaded again.
  }
  clearTimeout(timer);
  const left = (next.expires ?? Infinity) - Date.now();
  if (left < 2 ** 31) timer = setTimeout(() => connectionEnded(next), left);
}

function forget() {
  sent.clear();
  clearTimeout(timer);
  try {
    sessionStorage.removeItem(KEPT);
  } catch {
    // Nothing can be kept in this browser, so nothing is.
  }
  connection.set(undefined);
  form.endDemo();
}

/** The server does not take the access any more. The form stays. */
export function connectionEnded(record: Connection) {
  if (connection.get() !== record) return;
  const { iss, name } = record;
  if (record.clinician) recordSheet.set(undefined);
  forget();
  if (isDemo({ iss })) return lasting(DEMO_OVER);
  lasting(`The connection to ${name} has ended. The form is still here. To send it, connect again.`);
}

/** When the app is locked or was left alone: the patient's name and the access go too. */
export function leaveRecord() {
  attempt++;
  hideWaiting();
  recordSheet.set(undefined);
  forget();
  sent.clear();
}

/** The doctor's own Disconnect. */
export function disconnect() {
  leaveRecord();
  if (keepsForm()) location.replace(`/${location.hash}`);
}

/** Going to another page must not cost the form on screen. */
function keepsForm(): boolean {
  const trouble = draftTrouble.get();
  if (trouble) lasting(trouble === 'other tab' ? 'First choose which version of the form to keep.' : 'This form could not be kept. Finish it before going to another page.');
  else flushDraft();
  return !trouble;
}
