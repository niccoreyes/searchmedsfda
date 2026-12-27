/** What the developer is raising money for, from `public/support.json`. */
export interface Goal {
  title: string;
  url: string;
  /** How far it is, as the page of the fundraiser says it. */
  percent: number;
  /** Not known when the page hides it. */
  target?: number;
  currency?: string;
  /** The day the amount is of. It is shown with it. */
  asOf: string;
}

export const KOFI = 'https://ko-fi.com/niccoreyes';
const text = (value: unknown, most: number) => (typeof value === 'string' && value.trim() && value.length <= most ? value.trim() : undefined);
const amount = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined);

const APP = 'rxbuilder';

function readOne(entry: Record<string, unknown>): Goal | undefined {
  const { title, url, percent, target, currency, asOf } = entry;
  const goal = { title: text(title, 80), url: text(url, 200), percent: amount(percent), asOf: text(asOf, 10), ...(target !== undefined && { target: amount(target), currency: text(currency, 3) }) };
  // It can only ever lead to this one page.
  const own = goal.url === KOFI || goal.url?.startsWith(`${KOFI}/`);
  const whole = goal.title && own && goal.percent !== undefined && (target === undefined || (goal.target && /^[A-Z]{3}$/.test(goal.currency ?? ''))) && /^\d{4}-\d\d-\d\d$/.test(goal.asOf ?? '');
  return whole ? (goal as Goal) : undefined;
}

/**
 * The file lists every fundraiser with the apps it is for, so a new one needs no new version of the app.
 * The first one that is active and for this app counts.
 * `none`: there is none for this app now. Undefined: something in the file is not right, so nothing is known.
 */
export function readGoal(file: unknown): Goal | 'none' | undefined {
  const goals = (file as { goals?: unknown } | null | undefined)?.goals;
  if (!Array.isArray(goals)) return undefined;
  const ours = goals.filter((entry) => Array.isArray(entry?.apps) && entry.apps.includes(APP) && entry.active !== false);
  if (!ours.length) return goals.every((entry) => Array.isArray(entry?.apps)) ? 'none' : undefined;
  return ours.filter(({ active }) => active === true).map(readOne).find(Boolean);
}

/** For the length of the bar. The words keep what was said, also above 100. */
export const filled = ({ percent }: Goal) => Math.min(100, percent);
const SIGNS: Record<string, string> = { USD: '$', PHP: '₱', EUR: '€', GBP: '£' };
const money = (value: number, currency: string) => `${SIGNS[currency] ?? `${currency} `}${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
export const progress = ({ percent, target, currency }: Goal) => `${Math.floor(percent)}%${target ? ` of ${money(target, currency!)}` : ''} raised`;

/** The last answer that could be read, and when that was. A bad answer never takes its place. */
export interface Copy {
  goal: Goal | 'none';
  read: number;
}
const HOUR = 3_600_000;
/** Asked again after half a day. A copy may be shown, with its date, for two weeks, but only a copy of the last day may remind. */
export const AGE = { asks: 12 * HOUR, reminds: 24 * HOUR, shows: 14 * 24 * HOUR };
/** A copy from the future comes from a clock that was put back, and counts as old. */
export const within = (copy: Copy | undefined, age: number, now: number) => copy !== undefined && copy.read <= now && now - copy.read < age;

export function readCopy(kept: string | undefined): Copy | undefined {
  try {
    const { goal, read } = JSON.parse(kept ?? '') as { goal: unknown; read: unknown };
    const checked = goal === 'none' ? goal : readOne(goal as Record<string, unknown>);
    return checked && typeof read === 'number' ? { goal: checked, read } : undefined;
  } catch {
    return undefined;
  }
}

/** What the phone remembers, so that nobody is asked often. It stays on the phone. */
export interface Asked {
  /** Finished prescriptions and lab requests, each once, up to as many as needed. Only their own random numbers. */
  finished: string[];
  /** Different days on which something was finished, up to as many as needed. */
  days: string[];
  /** No reminder before this day. */
  quietUntil?: string;
  /** “Don’t remind me”: neither in the app nor by the phone. */
  off?: true;
  /** The person asked for the reminder by the phone. */
  byPhone?: true;
  /** The phone's own question was answered with no, so the app does not ask again. */
  refused?: true;
  /** The day the phone will remind. */
  planned?: string;
}
export const NEW: Asked = { finished: [], days: [] };
const ENOUGH = 5;
const DAYS = 3;
/** Days of quiet after a reminder, and after a tap on Support. */
export const QUIET = { reminded: 30, supported: 120 };

export function readAsked(kept: string | undefined): Asked {
  try {
    const asked = JSON.parse(kept ?? '') as Asked;
    return Array.isArray(asked.finished) && Array.isArray(asked.days) ? asked : NEW;
  } catch {
    return NEW;
  }
}

export function finish(asked: Asked, id: string, today: string): Asked {
  const add = (list: string[], one: string, enough: number) => (list.includes(one) || list.length >= enough ? list : [...list, one]);
  return { ...asked, finished: add(asked.finished, id, ENOUGH), days: add(asked.days, today, DAYS) };
}

const later = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** A longer quiet, such as after a tap on Support, stays. */
export const quietFor = (asked: Asked, days: number, today: string): Asked => {
  const until = later(today, days);
  return { ...asked, quietUntil: asked.quietUntil && asked.quietUntil > until ? asked.quietUntil : until };
};
/** The next day for the phone: a month from now, or when the quiet ends if that is later. */
export function nextByPhone({ quietUntil = '' }: Asked, today: string): string {
  const month = later(today, QUIET.reminded);
  return quietUntil > month ? quietUntil : month;
}

export const mayRemind = ({ off, quietUntil, finished, days }: Asked, today: string) => !off && (!quietUntil || today >= quietUntil) && finished.length >= ENOUGH && days.length >= DAYS;
