import { today } from '../dates';
import { draftTrouble, flushDraft, form } from '../form';
import { observable } from '../observable';
import type { Prescription } from '../prescription';
import { hideSnackbar, showSnackbar } from '../ui/Snackbar';
import { isDemo, isOver, KNOWN, PAGE, serverAddress, serverName, type Server } from './address';
import type { Access, Way } from './client.web';
import { isPatientOf } from './guard';
import { readPatient, sameName, type RecordPatient } from './patient';

/** A health record this tab is connected to, for the one patient that was open there. */
export interface Connection extends Access {
  patient: RecordPatient;
  /** What the patient is called on this device. The form is for this patient while it has this id. */
  localId: string;
}

/** What is on screen about it. `connect` with `launch` was asked for by a page outside this app. */
export type RecordSheet =
  | ({ kind: 'connect'; iss: string; clientId: string; error?: string } & Way)
  | { kind: 'patient' }
  /** As they were when the question was asked, so that what is confirmed is what goes. */
  | { kind: 'send'; record: Connection; rx: Prescription };

export const connection = observable<Connection | undefined>(undefined);
export const recordSheet = observable<RecordSheet | undefined>(undefined);

/** Of this tab only, and gone with it: another tab may be open for another patient. */
const KEPT = 'rx-smart-connection';
const PENDING = 'rx-smart-pending';
/** Addresses and public client ids that worked before. Nothing about patients or sign-ins. */
const SERVERS = 'rx-smart-servers';

const onPage = location.pathname === PAGE;

/** Fetched only by those who use it. */
const loadClient = () =>
  import('./client.web').catch(() => {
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

const lasting = (text: string) => showSnackbar({ text, tone: 'danger', stays: true, action: { title: 'OK', onPress: () => {} } });
const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'The health record could not be opened.');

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
  policy.content = `connect-src 'self' https://tx.fhirlab.net ${origins.join(' ')}`;
  document.head.append(policy);
}

interface Pending extends Way {
  server: Server;
}

async function start() {
  // The connection belongs to the other page. Here nobody would see that it is still there.
  if (!onPage) return forget();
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
    const other = await (await loadClient()).signIn(server, { launch, signInAt }, knownServer(iss) !== undefined, () => mine === attempt);
    if (!other || mine !== attempt) return;
    hideWaiting();
    recordSheet.set({ kind: 'connect', ...server, ...(launch && { launch }), signInAt: other });
  } catch (error) {
    if (mine !== attempt) return;
    hideWaiting();
    recordSheet.set({ kind: 'connect', ...server, ...(launch && { launch }), error: messageOf(error) });
  }
}

async function finish() {
  forget();
  const { takeTrip, finishSignIn, fetchPatient, localPatientId } = await loadClient();
  const trip = takeTrip(arrived);
  if (!trip) return lasting('This sign-in did not begin in this tab, so it was ignored. Connect again.');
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
    hold({ ...access, patient, localId });
    if (!isDemo(trip) && !isForPatient(form.get(), connection.get())) recordSheet.set({ kind: 'patient' });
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
export function connectionEnded({ iss, name, token }: Connection) {
  if (connection.get()?.token !== token) return;
  forget();
  if (isDemo({ iss })) return lasting('The demo has ended. Your own form is back, as you left it.');
  lasting(`The connection to ${name} has ended. The form is still here. To send it, connect again.`);
}

/** When the app is locked or was left alone: the patient's name and the access go too. */
export function leaveRecord() {
  attempt++;
  hideWaiting();
  recordSheet.set(undefined);
  forget();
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

/** Whether what is written now is for the patient who is open in the record. */
export const isForPatient = (rx: Prescription, record: Connection | undefined) =>
  record !== undefined &&
  rx.patientId === record.localId &&
  (isDemo(record) ? isPatientOf(rx, record.patient) : sameName(rx.patientName, record.patient.patientName));

const patientOf = ({ patient: { patientName, patientAge, patientSex, patientAddress }, localId }: Connection) => ({ patientId: localId, patientName, patientAge, patientSex, patientAddress });

/** Puts the patient on the form that is there, or on a new one with the prescriber's details. */
export function putOnForm(record: Connection, startNew: boolean) {
  const { patient, localId } = record;
  if (isDemo(record)) return form.update(patientOf(record));
  const earlier = form.get();
  const { patientName, patientAge, patientSex, patientAddress } = patient;
  if (startNew) form.startFor({ ...earlier, patientId: localId, patientName, patientAge, patientSex, patientAddress });
  // What the record does not know, such as the age, stays as it was typed for the same patient.
  else form.update({ patientId: localId, patientName, patientAge: patientAge || earlier.patientAge, patientSex: patientSex || earlier.patientSex, patientAddress: patientAddress || earlier.patientAddress });
  recordSheet.set(undefined);
  showSnackbar({ text: `The form is for ${patientName}.`, tone: 'success', action: { title: 'Undo', onPress: () => form.replace(earlier) } });
}
