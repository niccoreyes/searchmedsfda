import * as SecureStore from 'expo-secure-store';
import { dismissAuthSession, openAuthSessionAsync } from 'expo-web-browser';
import { AppState, Platform } from 'react-native';

import { today } from '../dates';
import { form } from '../form';
import { hideSnackbar, showSnackbar } from '../ui/Snackbar';
import { DEMO_OVER, isDemo, isOver, KNOWN, serverName, type Server } from './address';
import { fetchPatient, finishSignIn, isAnswerTo, localPatientId, prepareSignIn, type Way } from './client';
import { connection, lasting, messageOf, needsAnswer, patientOf, recordSheet, sent, takeDetails, type Connection } from './held';
import { readPatient } from './patient';
import { redirectAddress } from './platform';

export * from './held';

/** Addresses and public client ids that worked before. Nothing about patients or sign-ins. */
const SERVERS = 'rx-smart-servers';
const HERE = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

async function read<T>(key: string): Promise<T | undefined> {
  try {
    return (JSON.parse((await SecureStore.getItemAsync(key)) ?? 'null') as T | null) ?? undefined;
  } catch {
    return undefined;
  }
}

let servers: Server[] = [];
const knownServer = (iss: string) => [...servers, ...KNOWN].find((server) => server.iss === iss);
export const lastServer = () => servers[0];

function remember({ iss, clientId }: Server) {
  // The next one is asked for a real record again.
  if (isDemo({ iss })) return;
  servers = [{ iss, clientId }, ...servers.filter((other) => other.iss !== iss)].slice(0, 5);
  // When that fails, it is typed again next time.
  SecureStore.setItemAsync(SERVERS, JSON.stringify(servers), HERE).catch(() => {});
}

/** Runs once, after the unfinished form is back. The access itself is in memory only, and gone when the app is closed. */
export async function startRecord() {
  servers = (await read<Server[]>(SERVERS)) ?? [];
  AppState.addEventListener('change', (state) => {
    const record = connection.get();
    // Timers sleep with the app. After 15 minutes without use `store/keeping.ts` ends it.
    if (state === 'active' && record && isOver(record)) connectionEnded(record);
  });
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

/** Opens the server's sign-in page in the system's own sheet, which hands the answer to this app alone. */
export async function connect({ iss, clientId }: Server, { signInAt }: Way = {}) {
  const server = { iss, clientId };
  recordSheet.set(undefined);
  const mine = ++attempt;
  forget();
  showWaiting(iss);
  try {
    // The phone opens nothing on top of a sheet that is still closing, and takes the new page away with it.
    const closed = new Promise((resolve) => setTimeout(resolve, 700));
    const found = await prepareSignIn(server, { signInAt }, knownServer(iss) !== undefined);
    await closed;
    if (mine !== attempt) return;
    hideWaiting();
    if ('other' in found) return recordSheet.set({ kind: 'connect', ...server, signInAt: found.other });
    // On an iPhone nobody stays signed in for the next person. On Android the page belongs to the browser, and `ConnectSheet` says so.
    const result = await openAuthSessionAsync(found.page, redirectAddress(), { preferEphemeralSession: true }).catch((error) => {
      if (Platform.OS === 'android') throw new Error('This phone has no web browser that is turned on, and the sign-in needs one. Turn on Chrome or another browser, then try again.');
      throw error;
    });
    // Closed by the doctor.
    if (mine !== attempt || result.type !== 'success') return;
    const answer = new URL(result.url).searchParams;
    if (!isAnswerTo(found.trip, answer)) return lasting('That answer did not belong to this sign-in, so it was ignored. Connect again.');
    showWaiting(iss);
    const access = await finishSignIn(found.trip, answer);
    const patient = readPatient(await fetchPatient(access), today());
    const localId = await localPatientId(access);
    if (mine !== attempt) return;
    remember(server);
    hideWaiting();
    const record = { ...access, patient, localId };
    hold(record);
    if (!isDemo(server) && needsAnswer(form.get(), record)) recordSheet.set({ kind: 'patient' });
    else takeDetails(record);
  } catch (error) {
    if (mine !== attempt) return;
    hideWaiting();
    recordSheet.set({ kind: 'connect', ...server, error: messageOf(error) });
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;

function hold(next: Connection) {
  connection.set(next);
  if (isDemo(next)) form.startDemo(patientOf(next));
  clearTimeout(timer);
  const rest = (next.expires ?? Infinity) - Date.now();
  if (rest < 2 ** 31) timer = setTimeout(() => connectionEnded(next), rest);
}

function forget() {
  sent.clear();
  clearTimeout(timer);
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

export function leaveRecord() {
  attempt++;
  hideWaiting();
  // Android cannot, and says so by throwing. An answer that still comes from there is ignored.
  if (Platform.OS === 'ios') dismissAuthSession();
  recordSheet.set(undefined);
  forget();
  sent.clear();
}

/** The doctor's own Disconnect. */
export const disconnect = leaveRecord;
