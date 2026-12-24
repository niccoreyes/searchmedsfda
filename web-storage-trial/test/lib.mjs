import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import path from 'node:path';
import * as playwright from 'playwright';

export const ROOT = path.resolve(import.meta.dirname, '..');
export const APP = 'http://127.0.0.1:4230';
export const EHR = 'http://localhost:4231'; // another site, as an EHR would be
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.html': 'text/html' };

/**
 * App origin: /iso/<dir>/... sends COOP+COEP, /plain/<dir>/... does not. Same files, same origin.
 * EHR origin: /iso?src= and /plain?src= embed src with and without COOP+COEP on the parent.
 */
export const reports = []; // what test/frame.html posted
export function serve(dirs) {
  const app = http.createServer((q, r) => {
    if (q.method === 'POST') {
      let body = '';
      q.on('data', (d) => (body += d)).on('end', () => (reports.push(JSON.parse(body)), r.writeHead(204).end()));
      return;
    }
    const [, mode, dir, ...rest] = decodeURIComponent(q.url.split('?')[0]).split('/');
    const root = dirs[dir];
    const file = root && path.join(root, rest.join('/') || 'index.html');
    const headers = { 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'no-store' };
    if (mode === 'iso') {
      headers['Cross-Origin-Opener-Policy'] = 'same-origin';
      headers['Cross-Origin-Embedder-Policy'] = 'require-corp';
    }
    if (rest.join('/') === 'blank.html') {
      r.writeHead(200, { ...headers, 'content-type': 'text/html' });
      return r.end('<!doctype html><meta charset="utf-8"><title>app</title>');
    }
    if (!file || !file.startsWith(root) || !fs.existsSync(file)) return r.writeHead(404, headers).end();
    r.writeHead(200, { ...headers, 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    r.end(fs.readFileSync(file));
  });
  const ehr = http.createServer((q, r) => {
    const u = new URL(q.url, EHR);
    const headers = { 'content-type': 'text/html' };
    if (u.pathname === '/iso') {
      headers['Cross-Origin-Opener-Policy'] = 'same-origin';
      headers['Cross-Origin-Embedder-Policy'] = 'require-corp';
    }
    const allow = u.searchParams.get('allow') ? ' allow="cross-origin-isolated"' : '';
    r.writeHead(200, headers);
    r.end(`<!doctype html><title>EHR</title><iframe name="app" src="${u.searchParams.get('src')}"${allow}></iframe>`);
  });
  return Promise.all([
    new Promise((ok) => app.listen(4230, '127.0.0.1', ok)),
    new Promise((ok) => ehr.listen(4231, 'localhost', ok)),
  ]).then(() => () => (app.close(), ehr.close(), app.closeAllConnections(), ehr.closeAllConnections()));
}

export const newProfile = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rx-profile-'));

/**
 * A private home folder per profile. Playwright's WebKit keeps OPFS in ~/Library/WebKit, outside the
 * profile and shared by every run, so without this a scan would miss it and runs would disturb each other.
 */
function privateHome(dir) {
  fs.mkdirSync(path.join(dir, 'Library/Caches'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Library/Application Support'), { recursive: true });
  return { ...process.env, HOME: dir, CFFIXED_USER_HOME: dir };
}
export const persistent = (engine, dir, options = {}) =>
  playwright[engine].launchPersistentContext(path.join(dir, 'profile'), {
    ...options,
    ...(engine !== 'chromium' && { env: privateHome(dir) }),
  });
/**
 * Playwright starts Chromium with third-party storage partitioning switched off, which would make the
 * iframe results wrong. So Chromium is started here with its normal settings instead.
 */
export async function launch(engine, { dir = newProfile(), keep = false, ...options } = {}) {
  if (engine !== 'chromium') return playwright[engine].launch({ ...options, env: privateHome(dir) });
  const flags = ['--headless', '--remote-debugging-port=4235', `--user-data-dir=${dir}`, '--no-first-run', 'about:blank'];
  const child = spawn(playwright.chromium.executablePath(), flags, { stdio: 'ignore' });
  for (let i = 0; ; i++) {
    try {
      const browser = await playwright.chromium.connectOverCDP('http://127.0.0.1:4235');
      const close = browser.close.bind(browser);
      browser.close = async () => {
        const gone = new Promise((r) => child.once('exit', r));
        if (keep) await (await browser.newBrowserCDPSession()).send('Browser.close').catch(() => {}); // a clean shutdown
        else await close().then(() => child.kill());
        await gone;
        if (!keep) remove(dir);
      };
      return browser;
    } catch (e) {
      if (i > 50) throw e;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}
export const engines = (process.env.ENGINES ?? 'chromium,webkit,firefox').split(',');

/** Files anywhere in the browser profile that contain any needle, as UTF-8 or UTF-16LE. */
export function scan(dir, needles) {
  const wanted = needles.flatMap((n) =>
    Buffer.isBuffer(n) ? [n] : [Buffer.from(n, 'utf8'), Buffer.from(n, 'utf16le')],
  );
  const hits = [];
  let files = 0;
  let bytes = 0;
  for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const file = path.join(e.parentPath, e.name);
    let data;
    try {
      data = fs.readFileSync(file);
    } catch {
      continue; // removed while we looked
    }
    files++;
    bytes += data.length;
    if (wanted.some((w) => data.includes(w))) hits.push(path.relative(dir, file));
  }
  return { files, bytes, hits };
}

export const MARK = 'Zyxmarker';
export function patient(i, extra = {}) {
  const family = `${MARK}${String(i).padStart(5, '0')}`;
  return {
    resourceType: 'Patient',
    id: `synthetic-${i}`,
    identifier: [{ system: 'http://example.org/synthetic', value: `SYN-${i}` }],
    active: true,
    name: [{ use: 'official', family, given: [['Ana', 'Ben', 'Carla', 'Dan'][i % 4], `Test${i % 100}`] }],
    telecom: [{ system: 'phone', value: `000-${String(i).padStart(7, '0')}` }],
    gender: i % 2 ? 'male' : 'female',
    birthDate: `${1940 + (i % 70)}-0${1 + (i % 9)}-1${i % 10}`,
    address: [{ line: [`${i} Sample Street`], city: 'Sample City', postalCode: String(1000 + (i % 9000)), country: 'PH' }],
    ...extra,
  };
}
export const patients = (n, from = 0) => Array.from({ length: n }, (_, i) => patient(from + i));

/** Collects one line per check and never stops at a failure. */
export function reporter() {
  const rows = [];
  return {
    rows,
    async check(engine, area, name, run) {
      let ok = true;
      let detail;
      try {
        detail = await run();
      } catch (e) {
        ok = false;
        detail = String(e.message ?? e).split('\n')[0].slice(0, 300);
      }
      const text = detail === undefined ? '' : typeof detail === 'string' ? detail : JSON.stringify(detail);
      rows.push({ engine, area, name, ok, detail: text });
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${engine.padEnd(8)} ${area}: ${name}${text ? '  -> ' + text : ''}`);
    },
  };
}
export function assert(cond, message) {
  if (!cond) throw new Error(message);
}
export const eq = (a, b, what = 'value') =>
  assert(JSON.stringify(a) === JSON.stringify(b), `${what}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
export async function rejects(p, pattern) {
  let message = null;
  try {
    await p;
  } catch (e) {
    message = String(e.message);
  }
  assert(message !== null, `expected a failure matching ${pattern}`);
  assert(pattern.test(message), `failed with: ${message.slice(0, 200)}`);
}
/** A browser can still be writing for a moment after it reports that it closed. */
const leftovers = new Set();
export function remove(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    leftovers.delete(dir);
  } catch {
    leftovers.add(dir);
  }
}
process.on('exit', () => leftovers.forEach(remove));
