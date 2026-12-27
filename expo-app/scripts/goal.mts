/**
 * Brings `public/support.json` up to date with the fundraiser on the Ko-fi page: `npm run goal`, then publish the website.
 * Ko-fi has no address that gives this to apps, so the page is read once in the developer's own browser (agent-bridge).
 * Names of givers and messages are not read. Apps read only the file.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const PAGE = 'https://ko-fi.com/niccoreyes';
const FILE = new URL('../public/support.json', import.meta.url);
/** A fundraiser that names Rx Builder, or the developer's apps in general, is for this app. For another one, set `apps` by hand. */
const OURS = /rx ?builder|\bmy apps?\b|\bapp maintenance\b/i;
const SIGNS: Record<string, string> = { $: 'USD', '₱': 'PHP', '€': 'EUR', '£': 'GBP' };

interface Entry { apps: string[]; active: boolean; title: string; url: string; percent: number; target?: number; currency?: string; asOf: string }

const browser = (...args: string[]) => execFileSync('agent-bridge', args, { encoding: 'utf8', timeout: 30_000 }).trim();
const tab = String((JSON.parse(browser('--json', 'new', '--background', PAGE)) as { tab: { id: number } }).tab.id);
const read = (code: string): string => {
  const ask = () => browser('--tab', tab, 'eval', code);
  try {
    return ask();
  } catch {
    // The browser sometimes lets go of a page in the background.
    return ask();
  }
};
const text = (selector: string) => read(`(document.querySelector('${selector}')||{}).innerText||''`);
let seen: Record<'page' | 'title' | 'about' | 'done' | 'target' | 'url', string>;
try {
  browser('--tab', tab, 'wait', '--load', '--timeout', '20000');
  seen = {
    page: read(`(document.querySelector('meta[property="og:title"]')||{}).content||''`),
    title: text('#profileGoalTitle'),
    about: text('.goal-description'),
    target: text('#profileGoalTotal'),
    done: read("(document.querySelector('.progress .progress-bar')||{style:{}}).style.width||''"),
    url: read("(document.querySelector('#directGoalComms')||{}).value||''"),
  };
} finally {
  browser('--tab', tab, 'close');
}
if (!/^Support /.test(seen.page)) throw new Error(`Not the page that was expected: ${seen.page}`);

const { goals } = JSON.parse(readFileSync(FILE, 'utf8')) as { goals: Entry[] };
const now = new Date();
const asOf = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
const title = seen.title.trim();
const url = seen.url.startsWith(`${PAGE}/`) ? seen.url : PAGE;
const known = goals.find((entry) => (url === PAGE ? entry.title === title : entry.url === url));
const others = goals.filter((entry) => entry !== known).map((entry) => ({ ...entry, active: false }));

if (!title) {
  writeFileSync(FILE, `${JSON.stringify({ goals: goals.map((entry) => ({ ...entry, active: false })) }, null, 2)}\n`);
  console.log('There is no fundraiser on the page now. The app shows the card without a bar and does not remind.');
} else {
  const percent = Number(/^(\d+(?:\.\d+)?)%$/.exec(seen.done)?.[1]);
  if (!Number.isFinite(percent)) throw new Error('The page has a fundraiser, but how far it is could not be read. Nothing was changed.');
  const [, sign = '', sum = ''] = /([$₱€£])\s?([\d,.]+)/.exec(seen.target) ?? [];
  const apps = known?.apps ?? (OURS.test(`${title} ${seen.about}`) ? ['rxbuilder'] : []);
  // The target can be hidden on the page.
  const target = sum && { target: Number(sum.replaceAll(',', '')), currency: SIGNS[sign] };
  const entry: Entry = { apps, active: true, title, url, percent, ...(target || {}), asOf };
  writeFileSync(FILE, `${JSON.stringify({ goals: [entry, ...others] }, null, 2)}\n`);
  console.log(`${title}: ${percent}%${sum && ` of ${sign}${sum}`}, ${apps.length ? `for ${apps.join(', ')}` : 'NOT shown in any app: add the app to `apps` if it belongs to one'}.`);
}
