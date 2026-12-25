import { today } from '../dates';
import { draftTrouble, flushDraft, form } from '../form';
import { observable } from '../observable';
import type { Prescription } from '../prescription';
import { hideSnackbar, showSnackbar } from '../ui/Snackbar';
import { KNOWN, serverAddress, serverName, type Server } from './address';
import type { Access } from './client.web';
import { readPatient, sameName, type RecordPatient } from './patient';

/** A health record this tab is connected to, for the one patient that was open there. */
export interface Connection extends Access {
  patient: RecordPatient;
  /** What the patient is called on this device. The form is for this patient while it has this id. */
  localId: string;
}

/** What is on screen about it. `connect` with `launch` was asked for by a page outside this app. */
export type RecordSheet =
  | { kind: 'connect'; iss: string; clientId: string; launch?: { code: string; aud: string }; error?: string }
  | { kind: 'patient' }
  | { kind: 'send' };

export const connection = observable<Connection | undefined>(undefined);
export const recordSheet = observable<RecordSheet | undefined>(undefined);

/** Of this tab only, and gone with it: another tab may be open for another patient. */
const KEPT = 'rx-smart-connection';
const PENDING = 'rx-smart-pending';
/** Addresses and public client ids that worked before. Nothing about patients or sign-ins. */
const SERVERS = 'rx-smart-servers';

const PAGE = '/ehr.html';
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
export const lastServer = () => servers()[0];

function remember({ iss, clientId }: Server) {
  try {
    localStorage.setItem(SERVERS, JSON.stringify([{ iss, clientId }, ...servers().filter((other) => other.iss !== iss)].slice(0, 5)));
  } catch {
    // Then it is typed again next time.
  }
}

const lasting = (text: string) => showSnackbar({ text, tone: 'danger', action: { title: 'OK', onPress: () => {} } });
const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'The health record could not be opened.');

/** Runs once, after the unfinished form is back. */
export const startRecord = () => start().catch((error) => lasting(messageOf(error)));

async function start() {
  if (!onPage) return;
  if (arrived.has('state') || arrived.has('code') || arrived.has('error')) return finish();
  if (arrived.has('iss') || arrived.has('launch')) return launch();
  const pending = readJson<Server>(sessionStorage, PENDING);
  sessionStorage.removeItem(PENDING);
  if (pending) return connect(pending);
  const kept = readJson<Connection>(sessionStorage, KEPT);
  if (kept && !(await loadClient()).isOver(kept)) return hold(kept);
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
  const known = [...servers(), ...KNOWN].find((server) => server.iss === iss);
  // What the server expects back is its address as it wrote it, apart from encoding it twice.
  const details = { code, aud: /^https?%3A/i.test(aud) ? decodeURIComponent(aud) : aud };
  if (known) return connect(known, details);
  recordSheet.set({ kind: 'connect', iss, clientId: '', launch: details });
}

let attempt = 0;

/** Leaves for the server's sign-in page. A failure comes back to the sheet it was asked in. */
export async function connect(server: Server, launch?: { code: string; aud: string }) {
  if (!keepsForm()) return;
  recordSheet.set(undefined);
  if (!onPage) {
    sessionStorage.setItem(PENDING, JSON.stringify(server));
    location.assign(PAGE + location.hash);
    return;
  }
  const mine = ++attempt;
  forget();
  showSnackbar({ text: `Connecting to ${serverName(server.iss)}…`, action: { title: 'Cancel', onPress: () => attempt++ }, onClose: () => attempt++ });
  try {
    await (await loadClient()).signIn(server, launch, () => mine === attempt);
  } catch (error) {
    if (mine !== attempt) return;
    hideSnackbar();
    recordSheet.set({ kind: 'connect', ...server, ...(launch && { launch }), error: messageOf(error) });
  }
}

async function finish() {
  forget();
  const { takeTrip, finishSignIn, fetchPatient, localPatientId } = await loadClient();
  const trip = takeTrip(arrived);
  if (!trip) return lasting('This sign-in did not begin in this tab, so it was ignored. Connect again.');
  showSnackbar({ text: `Connecting to ${serverName(trip.iss)}…`, action: { title: 'Cancel', onPress: () => attempt++ }, onClose: () => attempt++ });
  const mine = ++attempt;
  try {
    const access = await finishSignIn(trip, arrived);
    const patient = readPatient(await fetchPatient(access), today());
    const localId = await localPatientId(access);
    if (mine !== attempt) return;
    remember(trip);
    hideSnackbar();
    hold({ ...access, patient, localId });
    if (!isForPatient(form.get(), connection.get())) recordSheet.set({ kind: 'patient' });
  } catch (error) {
    if (mine !== attempt) return;
    if (trip.fromRecord) return lasting(messageOf(error));
    hideSnackbar();
    recordSheet.set({ kind: 'connect', iss: trip.iss, clientId: trip.clientId, error: messageOf(error) });
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;

function hold(next: Connection) {
  connection.set(next);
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
  sessionStorage.removeItem(KEPT);
  connection.set(undefined);
}

/** The server does not take the access any more. The form stays. */
export function connectionEnded({ name, token }: Connection) {
  if (connection.get()?.token !== token) return;
  forget();
  lasting(`The connection to ${name} has ended. The form is still here. To send it, connect again.`);
}

/** When the app is locked or was left alone: the patient's name and the access go too. */
export function leaveRecord() {
  attempt++;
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
  record !== undefined && rx.patientId === record.localId && sameName(rx.patientName, record.patient.patientName);

/** Puts the patient on the form that is there, or on a new one with the prescriber's details. */
export function putOnForm({ patient, localId }: Connection, startNew: boolean) {
  const earlier = form.get();
  const { patientName, patientAge, patientSex, patientAddress } = patient;
  if (startNew) form.startFor({ ...earlier, patientId: localId, patientName, patientAge, patientSex, patientAddress });
  // What the record does not know, such as the age, stays as it was typed for the same patient.
  else form.update({ patientId: localId, patientName, patientAge: patientAge || earlier.patientAge, patientSex: patientSex || earlier.patientSex, patientAddress: patientAddress || earlier.patientAddress });
  recordSheet.set(undefined);
  showSnackbar({ text: `The form is for ${patientName}.`, tone: 'success', action: { title: 'Undo', onPress: () => form.replace(earlier) } });
}
