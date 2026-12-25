/**
 * Polite, resumable reading of price pages. Every answer is kept in the cache folder, and the date of a
 * row is the day its file was written. Delete a source's folder to read it afresh.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const cache = process.env.PRICES_CACHE ?? join(import.meta.dirname, '../../.prices-cache');
const AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/** One product as the shop lists it, before anything is read out of its words. */
export interface Listing {
  title: string;
  /** The regular price in pesos. */
  price: number;
  /** A lower price offered for a time. */
  promo?: number;
  url: string;
  /** The day the page was read, YYYY-MM-DD. */
  read: string;
  /** Description, when the shop gives one. */
  text?: string;
  /** The maker or seller named by the shop. */
  vendor?: string;
  /** The shop marks it as needing a prescription. */
  rx?: boolean;
  /** Price is said to be for one of these. */
  each?: string;
}

export function day(file: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(statSync(file).mtime);
}

export function folder(source: string): string {
  const path = join(cache, source);
  mkdirSync(path, { recursive: true });
  return path;
}

let last = 0;
let failures = 0;

export async function polite(url: string, headers: Record<string, string> = {}, gap = 1200): Promise<Response> {
  for (;;) {
    await new Promise((done) => setTimeout(done, Math.max(0, last + gap - Date.now())));
    last = Date.now();
    const response = await fetch(url, { headers: { 'User-Agent': AGENT, ...headers } }).catch(() => undefined);
    if (response?.ok) {
      failures = 0;
      return response;
    }
    // Repeated errors mean the site does not want this now.
    if (++failures >= 3) throw new Error(`${url}: ${response?.status ?? 'no answer'}`);
    last += 10_000;
  }
}

/** The text of a page, from the cache when it was read before. */
export async function page(file: string, url: string, headers?: Record<string, string>): Promise<{ text: string; read: string }> {
  if (!existsSync(file)) writeFileSync(file, await (await polite(url, headers)).text());
  return { text: readFileSync(file, 'utf8'), read: day(file) };
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', times: 'x', micro: 'µ', reg: '', trade: '' };

export function plain(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, hex, code) => String.fromCodePoint(parseInt(code, hex ? 16 : 10)))
    .replace(/&([a-z]+);/gi, (whole, name) => NAMED[name.toLowerCase()] ?? whole)
    .replace(/\s+/g, ' ')
    .trim();
}

export function save(source: string, listings: Listing[]): void {
  const unique = [...new Map(listings.map((listing) => [`${listing.url}|${listing.title}`, listing])).values()];
  writeFileSync(join(cache, `${source}.json`), JSON.stringify(unique, null, 1));
  console.log(`${source}: ${unique.length} listings`);
}
