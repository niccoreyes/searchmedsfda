/**
 * Answers /support.json: the fundraiser that is on Ko-fi now, in the form the phone apps read (expo-app/src/support/rules.ts).
 * It is read from Ko-fi's own goal bar, the one made for showing a goal elsewhere, so a change on Ko-fi needs no work here.
 * No amount is written down in this project. When Ko-fi cannot be read this is an error, and the phones keep their last good answer.
 */
const PAGE = 'https://ko-fi.com/niccoreyes';
const BAR = 'https://ko-fi.com/streamalerts/goaloverlay/';
/** The website's network keeps an answer this long, however many phones ask. */
const FRESH = 300;
const SIGNS: Record<string, string> = { $: 'USD', '₱': 'PHP', '€': 'EUR', '£': 'GBP' };

/** Undoes what the bar does to text: written for a script, and in that for a page. */
function plain(text: string): string {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  const letter = (code: number) => (code <= 0x10ffff ? String.fromCodePoint(code) : '');
  return text
    .replace(/\\(?:u([\da-f]{4})|x([\da-f]{2})|(.))/gi, (_, u, x, other) => (u || x ? letter(parseInt(u ?? x, 16)) : /[nrt]/.test(other) ? ' ' : other))
    .replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (all, hex, number, name) => (hex ? letter(parseInt(hex, 16)) : number ? letter(Number(number)) : (named[name] ?? all)))
    .replace(/\s+/g, ' ')
    .trim();
}

/** What the bar says, `none` when no goal is set, undefined when it cannot be understood. */
export function readBar(page: string, day: string) {
  const start = page.search(/data:\s*\{\s*title:/);
  if (start < 0) return undefined;
  const data = page.slice(start, start + 3000);
  const field = (name: string) => {
    const found = new RegExp(`\\b${name}:\\s*(?:'((?:[^'\\\\]|\\\\.)*)'|null)`).exec(data);
    return found ? plain(found[1] ?? '') : undefined;
  };
  const [amount, done] = [field('amount'), field('percentage')];
  if (amount === undefined || done === undefined) return undefined;
  const target = Number(amount.replaceAll(',', ''));
  if (!target) return Number.isNaN(target) ? undefined : 'none';
  const percent = Number(done.replaceAll(',', ''));
  if (target < 0 || !done || !(percent >= 0)) return undefined;
  const sign = field('currency') ?? '';
  const currency = SIGNS[sign] ?? (/^[A-Z]{3}$/.test(sign) ? sign : undefined);
  return {
    apps: ['rxbuilder'],
    active: true,
    title: [...(field('title') || 'Ko-fi goal')].slice(0, 80).join('').slice(0, 80),
    // The page itself always shows the goal of now.
    url: PAGE,
    percent,
    // The amount can be hidden on Ko-fi. An unknown currency is not guessed.
    ...(field('showGoal') !== 'False' && currency && { target, currency }),
    asOf: day,
  };
}

/** The day in Manila, as 2026-12-27. */
const today = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);

export async function GET(): Promise<Response> {
  // The address of the bar also opens the messages of givers, so it is a setting of the website and not in this public project.
  const key = process.env.KOFI_GOAL_BAR;
  let why = 'KOFI_GOAL_BAR is not set';
  if (key) {
    try {
      const answer = await fetch(BAR + key, { signal: AbortSignal.timeout(8_000) });
      const goal = answer.ok ? readBar(await answer.text(), today()) : undefined;
      if (goal) return Response.json({ goals: goal === 'none' ? [] : [goal] }, { headers: { 'Cache-Control': `public, max-age=0, s-maxage=${FRESH}` } });
      why = answer.ok ? 'the bar has another form' : `Ko-fi answered ${answer.status}`;
    } catch (error) {
      why = `Ko-fi did not answer: ${(error as Error).name}`;
    }
  }
  console.error(`No goal: ${why}`);
  return Response.json({ error: 'The goal cannot be read now.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
}
