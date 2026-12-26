/**
 * Counts visits and how fast the page is, with the scripts of the host. Both are told only the plain address
 * and the name of the site the visitor came from: nothing that was typed. With a speed goes the `id` or the tag
 * and classes of the element it was measured on, which the script cannot leave out. So neither may ever hold
 * anything of a patient, a medicine or a search: e2e/visits.spec.ts checks that.
 */

/** Previews and copies on a developer's machine are not counted. */
const COUNTED = ['rxbuilder.vercel.app', 'searchmedsfda.vercel.app'];

type Told = { url: string };
type Queue = Window & { [name in 'va' | 'si']?: (...given: unknown[]) => void } & { [name in 'vaq' | 'siq']?: unknown[] };

const CODES = ['iss', 'launch', 'code', 'state'];

/** A record system opens the app with codes in its address, on a page of its own. None of that is counted. */
export const isCounted = ({ hostname, pathname, search }: Pick<Location, 'hostname' | 'pathname' | 'search'>) => {
  const given = new URLSearchParams(search);
  return COUNTED.includes(hostname) && pathname === '/' && !CODES.some((name) => given.has(name));
};

/** "https://www.example.com/page?id=1" as "https://www.example.com/". */
export const siteOf = (address: string) => /^[a-z][a-z0-9+.-]*:\/\/[^/?#@]+(?=[/?#]|$)/i.exec(address)?.[0].concat('/') ?? '';

export function countVisit() {
  if (!isCounted(location)) return;
  const site = siteOf(document.referrer);
  Object.defineProperty(document, 'referrer', { configurable: true, get: () => site });
  const page = window as Queue;
  const plain = (told: Told) => ({ ...told, url: `${location.origin}/` });
  page.va = (...given) => void (page.vaq ??= []).push(given);
  page.si = (...given) => void (page.siq ??= []).push(given);
  page.va('beforeSend', plain);
  page.si('beforeSend', plain);
  load('/_vercel/insights/script.js');
  load('/_vercel/speed-insights/script.js', { softNavs: 'false' });
}

/** Blocked or offline, nothing is counted and nothing else changes. */
function load(src: string, data: Record<string, string> = {}) {
  const script = document.createElement('script');
  script.src = src;
  script.async = true;
  Object.assign(script.dataset, data);
  document.head.append(script);
}
