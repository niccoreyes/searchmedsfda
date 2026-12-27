import { Linking, Platform } from 'react-native';

import { today } from '../dates';
import { draftTrouble, form } from '../form';
import { readNote, writeNote } from '../kept';
import { observable } from '../observable';
import type { Prescription } from '../prescription';
import { SITE } from '../screens/about/policy';
import { hasMessage, hideSnackbar, showSnackbar, type SnackbarMessage } from '../ui/Snackbar';
import { phone } from './phone';
import { AGE, finish, KOFI, mayRemind, nextByPhone, QUIET, quietFor, readAsked, readCopy, readGoal, within, type Asked, type Copy, type Goal } from './rules';

/** The whole donation part, for each platform. With `false` a build has no card in About and no reminders, and asks for no file. */
const DONATIONS: Partial<Record<typeof Platform.OS, boolean>> = { ios: true, android: true, web: true };
export const donations = DONATIONS[Platform.OS] === true;

// The app never asks Ko-fi. The website does (api/goal.ts) and gives the goal of now as one small public file.
// The app keeps the last good answer: shown at once, asked for again at most once an hour.
const COPY = 'goal';
const TRIED = 'goal-asked';
let copy: Copy | undefined = donations ? readCopy(readNote(COPY)) : undefined;
const shown = () => (copy && copy.goal !== 'none' && within(copy, AGE.shows, Date.now()) ? copy.goal : undefined);
/** For the card in About, which gives the date of the amount. Without it the card has no amount, and nothing is said about it. */
export const goal = observable<Goal | undefined>(shown());
/** A reminder needs to know that there still is a goal. */
const active = () => copy !== undefined && copy.goal !== 'none' && within(copy, AGE.reminds, Date.now());

const NOTE = 'support';
export const asked = observable<Asked>(donations ? readAsked(readNote(NOTE)) : readAsked(undefined));
const keep = (next: Asked) => {
  asked.set(next);
  writeNote(NOTE, JSON.stringify(next));
};

const LIMIT = 10_000;
/** When the app comes to the front, if the last answer is old enough: one small public file from the app's own website. Nothing is sent along. */
export async function lookForGoal() {
  if (!donations) return;
  const tried = Number(readNote(TRIED) ?? NaN);
  if (!(tried <= Date.now() && Date.now() - tried < AGE.asks)) await ask();
  if (copy?.goal === 'none') drop();
  goal.set(shown());
  await inTurn(tend);
}

async function ask() {
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), LIMIT);
  try {
    const answer = await fetch(Platform.OS === 'web' ? '/support.json' : `${SITE}/support.json`, { credentials: 'omit', signal: late.signal });
    // An answer that is no use counts as well. Without a connection nothing was asked.
    writeNote(TRIED, String(Date.now()));
    const found = answer.ok ? readGoal(await answer.json()) : undefined;
    if (!found) return;
    copy = { goal: found, read: Date.now() };
    writeNote(COPY, JSON.stringify(copy));
  } catch {
    // No connection, too slow, or not a file that can be read: the copy stays, and the next start asks again.
  } finally {
    clearTimeout(timer);
  }
}

/** In the phone's browser or a new tab, never inside the app. */
export function openKofi() {
  quiet(QUIET.supported);
  Linking.openURL(goal.get()?.url ?? KOFI).catch(() => {});
}
export const setReminders = (on: boolean) => {
  const { off, byPhone, ...rest } = asked.get();
  keep(on ? rest : { ...rest, off: true });
  if (!on) cancel();
};

// One reminder, which comes in the app or by the phone. Both go by `quietUntil`.

/** The next one waits, whichever it is. */
function quiet(days: number) {
  keep(quietFor(asked.get(), days, today()));
  void inTurn(async () => {
    if (!asked.get().planned) return;
    drop();
    await plan();
  });
}

/** One after the other, so that no two are planned. */
let last: Promise<unknown> = Promise.resolve();
const inTurn = (work: () => Promise<void>) => (last = last.then(work).catch(() => {}));

function drop() {
  const { planned, ...rest } = asked.get();
  phone.cancelReminder();
  if (planned) keep(rest);
}

/** At once, and again after a plan that may be under way. */
function cancel() {
  drop();
  void inTurn(async () => drop());
}

const HOUR = 10;
async function plan() {
  const wanted = () => active() && asked.get().byPhone && !asked.get().off && !asked.get().planned;
  if (!wanted() || (await phone.reminderState()) !== 'on' || !wanted()) return;
  const day = nextByPhone(asked.get(), today());
  await phone.planReminder(day, HOUR, 'Rx Builder', 'Rx Builder is free and kept up by one developer. Tap to see how you can help.');
  if (wanted()) keep({ ...asked.get(), planned: day });
  else phone.cancelReminder();
}

/** When the app is opened: sees whether the phone has reminded, and only then plans the next one. */
async function tend() {
  const { planned } = asked.get();
  if (planned) {
    const waits = await phone.plannedReminder();
    const allowed = (await phone.reminderState()) === 'on';
    if (waits && allowed && planned >= today()) return;
    drop();
    // The phone has shown it, maybe only just, so the one in the app waits a month from now.
    if (!waits && allowed) keep(quietFor(asked.get(), QUIET.reminded, today()));
  }
  await plan();
}

/** Whether the phone will remind, for the switch in About. */
export const byPhone = observable<'yes' | 'no' | 'none'>('no');
export async function lookAtPhone() {
  const state = donations ? await phone.reminderState().catch(() => 'none' as const) : 'none';
  byPhone.set(state === 'none' ? 'none' : state === 'on' && asked.get().byPhone ? 'yes' : 'no');
  return state === 'on';
}

/** Only after a tap on it. Returns false when the phone's settings are in the way. */
export async function remindByPhone(on: boolean): Promise<boolean> {
  if (!on) {
    const { byPhone: _, ...rest } = asked.get();
    keep(rest);
    cancel();
    byPhone.set('no');
    return true;
  }
  let state = await phone.reminderState();
  if (state === 'off' || (state === 'ask' && asked.get().refused)) return false;
  if (state === 'ask') state = (await phone.ask()) ? 'on' : 'ask';
  if (state !== 'on') {
    keep({ ...asked.get(), refused: true });
    return true;
  }
  const { off, refused, ...rest } = asked.get();
  keep({ ...rest, byPhone: true });
  byPhone.set('yes');
  await inTurn(plan);
  return true;
}

/** After the message that the work is done has gone. */
const CALM = 6500;
let waiting: ReturnType<typeof setTimeout> | undefined;

/** Saved, printed or sent as a page. Counted here only, for the reminder. */
export function finished(rx: Prescription) {
  if (!donations || rx.demo) return;
  keep(finish(asked.get(), rx.id, today()));
  clearTimeout(waiting);
  // Whoever has gone on writing by then is left alone.
  const then = form.get();
  if (active() && mayRemind(asked.get(), today())) waiting = setTimeout(() => remind(then), CALM);
}

/** Whoever writes on is left alone, and so is whoever has another message to read. */
async function remind(rx: Prescription) {
  if (form.get() !== rx) return;
  await inTurn(tend);
  const mayAsk = !asked.get().byPhone && !asked.get().refused && (await phone.reminderState().catch(() => 'none')) !== 'none';
  if (form.get() !== rx || hasMessage() || draftTrouble.get() || !active() || !mayRemind(asked.get(), today())) return;
  quiet(QUIET.reminded);
  const message: SnackbarMessage = {
    text: 'One developer keeps Rx Builder going. Can you help?',
    choices: [
      { title: 'Don’t remind me', onPress: () => setReminders(false) },
      ...(mayAsk ? [{ title: 'Notify me monthly', onPress: () => void remindByPhone(true) }] : []),
      { title: 'Support', onPress: openKofi },
    ],
    onGone: () => leave(),
  };
  const leave = form.subscribe(() => hideSnackbar(message));
  showSnackbar(message);
}
