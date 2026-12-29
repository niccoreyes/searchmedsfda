/** Everything around the prescription: About, sharing, installing, updates, previews and startup. */
import { expect, test as base, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join, relative } from 'node:path';
import jsQR from 'jsqr';

import { listDate } from '../src/screens/about/listDate';

const app = join(__dirname, '..');
const dist = join(app, 'dist');
/** Today's app, at the root of the repository. */
const earlier = join(app, '..');
const SERVER = 'https://tx.fhirlab.net/**';
const LIST = 'https://tx.fhirlab.net/fhir/CodeSystem/TestPHFDACPRCS';
const version = (JSON.parse(readFileSync(join(app, 'app.json'), 'utf8')) as { expo: { version: string } }).expo.version;
const shipped = JSON.parse(readFileSync(join(app, 'src/drugs/shipped.json'), 'utf8')) as { version: string };
const summary = { resourceType: 'CodeSystem', status: 'active', content: 'complete', version: shipped.version, count: 65476 };

/** Fails on script errors, console errors and anything the security policy blocks. */
const test = base.extend<{ watched: string[] }>({
  watched: [
    async ({ page, context }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => !/ResizeObserver loop/.test(String(error)) && problems.push(String(error)));
      page.on('console', (message) => {
        const text = message.text();
        if (/Content.Security.Policy/i.test(text)) problems.push(text);
        else if (message.type() === 'error' && !/ERR_|Failed to load resource|access.control|Load failed/i.test(text)) problems.push(text);
      });
      await context.route(SERVER, (route) => route.fulfill({ json: summary, headers: { 'Access-Control-Allow-Origin': '*' } }));
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const { headers } = JSON.parse(readFileSync(join(app, '../vercel.json'), 'utf8')) as {
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
};

/** One address whose content can be swapped, as a new release does, with a drug server under test control. */
async function site(root: string) {
  const state = { root, drugServer: 'current' as 'current' | 'silent' | 'newer' };
  const server: Server = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url!, 'http://x');
    if (pathname === '/drug-server') {
      if (state.drugServer === 'silent') return;
      if (state.drugServer === 'newer' && !searchParams.has('_summary')) return;
      response.end(JSON.stringify(state.drugServer === 'newer' ? { ...summary, version: '2099.1.1.0000' } : summary));
      return;
    }
    const named = join(state.root, decodeURIComponent(pathname));
    const file = existsSync(named) && statSync(named).isDirectory() ? join(named, 'index.html') : named;
    if (!file.startsWith(state.root) || !existsSync(file) || !statSync(file).isFile()) return void response.writeHead(404).end();
    response.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
    response.setHeader('Cache-Control', 'no-cache');
    // Today's app is served without these; its inline scripts would not run under them.
    if (state.root !== earlier) {
      for (const rule of headers) {
        if (new RegExp(`^${rule.source}$`).test(pathname)) for (const { key, value } of rule.headers) response.setHeader(key, value);
      }
    }
    const bytes = readFileSync(file);
    response.end(state.root !== earlier && file.endsWith('.js') ? bytes.toString().replaceAll(LIST, '/drug-server') : bytes);
  });
  const port = Number(process.env.PORT ?? 4220) + 1 + test.info().parallelIndex;
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    state,
    url: `http://localhost:${port}/`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

/** The same app as a later release: its main file changed, and so its name and the worker. */
function laterBuild(): string {
  const copy = join(app, 'test-results', `later-${test.info().parallelIndex}`);
  rmSync(copy, { recursive: true, force: true });
  cpSync(dist, copy, { recursive: true });
  const folder = join(copy, '_expo/static/js/web');
  const page = join(copy, 'index.html');
  // A library loaded later may be called index too, so the page says which one is the app.
  const main = /\/(index-[^"/]*\.js)"/.exec(readFileSync(page, 'utf8'))![1]!;
  const renamed = main.replace('index-', 'index-later');
  renameSync(join(folder, main), join(folder, renamed));
  writeFileSync(join(folder, renamed), `${readFileSync(join(folder, renamed))}\nwindow.__laterBuild=true;\n`);
  writeFileSync(page, readFileSync(page, 'utf8').replace(main, renamed));
  execFileSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/finish-web.mts', relative(app, copy)], { cwd: app });
  return copy;
}

const isPhone = (page: Page) => page.viewportSize()!.width < 840;
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-app-${name}.png` });
const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) });
const about = (page: Page) => tab(page, 'About');
const ready = (page: Page) => expect(page.getByText(/^6\d,\d{3} drugs/)).toBeVisible();
const banner = (page: Page) => page.getByText('A new version of Rx Builder is ready.');
const controlled = (page: Page) => page.waitForFunction(() => !!navigator.serviceWorker.controller);
const cacheNames = (page: Page) => page.evaluate(async () => (await caches.keys()).join(' '));

async function toForm(page: Page) {
  if (!isPhone(page)) return;
  const side = page.getByRole('tab', { name: /^Prescription/ });
  if (!(await side.isVisible())) await tab(page, 'Rx').click();
  await side.click();
  await expect(page.getByLabel('Patient name')).toBeVisible();
}

test('About says what the app does, where the list comes from and which version this is', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await about(page).click();
  await expect(page.getByText(`Version ${version}`, { exact: true })).toBeVisible();
  await shot(page, 'about');
  const open = async (row: string) => page.getByRole('link', { name: row, exact: true }).click();
  const close = () => page.getByRole('button', { name: 'Back to About' }).click();
  await open('This app');
  await expect(page.getByText(`Version ${version}. Developed by Thomas Reyes.`)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Source code' })).toHaveAttribute('target', '_blank');
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await expect(page.getByText('You have the newest version.')).toBeVisible();
  await close();
  await open('Privacy');
  await expect(page.getByText(/Saved patients are encrypted/)).toBeVisible();
  await close();
  await open('Sources');
  await expect(page.getByText(new RegExp(`^6\\d,\\d{3} drugs from the FDA Philippines drug products database, list ${shipped.version.replaceAll('.', '\\.')} of ${listDate(shipped.version)}\\.$`))).toBeVisible();
  await expect(page.getByRole('link', { name: 'FDA Philippines verification portal' })).toHaveAttribute('href', 'https://verification.fda.gov.ph/');
  await close();
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(page, 'about-dark');
});

/** Reads a QR code from what is on the screen. */
async function readQr(page: Page) {
  const picture = await page.getByRole('img', { name: /^QR code for / }).screenshot();
  const { data, width, height } = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    return { data: Array.from(context.getImageData(0, 0, image.width, image.height).data), width: image.width, height: image.height };
  }, picture.toString('base64'));
  return jsQR(new Uint8ClampedArray(data), width, height)?.data;
}

/** In the header on wide screens, in About on phones. */
async function shareApp(page: Page) {
  if (!isPhone(page)) return page.getByRole('banner').getByRole('button', { name: 'Share app' }).click();
  await expect(page.getByRole('banner').getByRole('button')).toHaveCount(0);
  await about(page).click();
  await page.getByRole('button', { name: 'Share Rx Builder' }).click();
}

test('shares only the address, with a QR code made here', async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    const { protocol, hostname } = new URL(request.url());
    if (protocol.startsWith('http') && !['localhost', 'tx.fhirlab.net'].includes(hostname)) outside.push(request.url());
  });
  await page.addInitScript(() => {
    const sent: unknown[] = [];
    Object.assign(window, { sent });
    Object.defineProperty(navigator, 'share', { value: async (data: unknown) => void sent.push(data), configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => void sent.push(text) }, configurable: true });
  });
  await page.goto('/');
  await ready(page);
  await toForm(page);
  await page.getByLabel('Patient name').fill('Juan Dela Cruz');
  await shareApp(page);
  const sheet = page.getByRole('dialog', { name: 'Share Rx Builder' });
  const address = `${baseURL}/`;
  await expect(sheet.getByText(address, { exact: true })).toBeVisible();
  expect(await readQr(page)).toBe(address);
  await shot(page, 'share');
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await readQr(page)).toBe(address);
  await shot(page, 'share-dark');
  await sheet.getByRole('button', { name: 'Share link' }).click();
  await sheet.getByRole('button', { name: 'Copy link' }).click();
  await expect(sheet.getByText('Link copied.')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { sent: unknown[] }).sent)).toEqual([{ title: 'Rx Builder', url: address }, address]);
  expect(outside).toEqual([]);
});

test('without a share sheet the link is copied', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }));
  await page.goto('/');
  await shareApp(page);
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share link' })).toHaveCount(0);
});

test('offers to install the way this browser can, and not once installed', async ({ page, browserName }) => {
  await page.goto('/#about-install');
  const section = page.getByRole('heading', { name: 'Install on this device' });
  await expect(section).toBeVisible();
  if (browserName === 'webkit' && isPhone(page)) await expect(page.getByText(/Add to Home Screen/)).toBeVisible();
  await page.evaluate(() => {
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => void Object.assign(window, { prompted: true }),
    });
    dispatchEvent(offer);
  });
  await page.getByRole('button', { name: 'Install app' }).click();
  expect(await page.evaluate(() => (window as { prompted?: boolean }).prompted)).toBe(true);
  await page.evaluate(() => dispatchEvent(new Event('appinstalled')));
  await expect(page.getByText('Rx Builder is installed on this device.')).toBeVisible();
});

test('has the manifest, icons, colours and link preview in place', async ({ page, request }) => {
  const response = await request.get('/');
  const html = await response.text();
  for (const tag of [
    '<meta property="og:title" content="Rx Builder + FDA Drug Search" />',
    'property="og:description" content="Find FDA-registered medicines',
    'property="og:image" content="https://rxbuilder.vercel.app/images/opengraphurl.png?v=2"',
    'name="twitter:card" content="summary_large_image"',
    'content="#134e4a" media="(prefers-color-scheme: dark)"',
  ]) expect(html).toContain(tag);
  expect(html).not.toContain('og:url"');
  expect((await request.get('/images/opengraphurl.png')).status()).toBe(200);
  expect(response.headers()['content-security-policy']).toContain("script-src 'self';");
  expect(response.headers()['cache-control']).toBe('no-cache');
  expect((await request.get('/sw.js')).headers()['cache-control']).toBe('no-cache');
  const manifest = (await (await request.get('/manifest.json')).json()) as { display: string; icons: { src: string; purpose?: string }[] };
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.filter((icon) => icon.purpose === 'maskable')).toHaveLength(2);
  for (const src of [...manifest.icons.map((icon) => icon.src), '/favicon.svg']) expect((await request.get(src)).status(), src).toBe(200);
  await page.goto('/');
  const main = await page.locator('script[src^="/_expo/"]').first().getAttribute('src');
  expect((await request.get(main!)).headers()['cache-control']).toContain('immutable');
});

test('says so without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(baseURL!);
  await expect(page.locator('noscript p')).toHaveText('Rx Builder needs JavaScript. Turn it on in your browser, then reload this page.');
  await expect(page.locator('noscript p')).toBeVisible();
  await shot(page, 'no-javascript');
  await context.close();
});

test('shows a way to reload when the app cannot start', async ({ page }) => {
  await page.route(/\/index-[^/]*\.js$/, (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Rx Builder could not start.');
  await shot(page, 'start-failed');
  await page.unroute(/\/index-[^/]*\.js$/);
  await page.getByRole('button', { name: 'Reload' }).click();
  await ready(page);
});

test('the status settles: up to date, offline, updating and no answer', async ({ page, context }) => {
  const server = await site(dist);
  const status = (name: string) => page.getByRole('banner').getByRole('img', { name: new RegExp(`^${name}\\.`) });
  await page.goto(`${server.url}#about`);
  await expect(status('FHIR')).toBeVisible({ timeout: 8_000 });
  await context.setOffline(true);
  await expect(status('Offline')).toBeVisible({ timeout: 1_000 });
  await context.setOffline(false);
  await expect(status('FHIR')).toBeVisible({ timeout: 8_000 });
  server.state.drugServer = 'newer';
  await page.reload();
  await expect(status('Updating')).toBeVisible({ timeout: 8_000 });
  server.state.drugServer = 'silent';
  await page.reload();
  await expect(status('No server')).toBeVisible({ timeout: 15_000 });
  await shot(page, 'no-server');
  server.close();
});

/** What today's app left on the device. */
const kept = (page: Page) =>
  page.evaluate(async () => ({
    draft: localStorage.getItem('rxBuilderSave_v2'),
    signature: localStorage.getItem('rxSignatureData'),
    drugCache: (await indexedDB.databases()).filter((db) => db.name === 'rxBuilderDB').map((db) => db.version),
  }));

for (const slow of [false, true]) test(`replaces today’s app and gives way to it again, keeping what it stored${slow ? ', on a slow start' : ''}`, async ({ page, watched }) => {
  const server = await site(earlier);
  const oldApp = page.locator('#dataSourceBadge');
  await page.goto(server.url);
  await expect(oldApp).toBeAttached();
  await controlled(page);
  await page.evaluate(async () => {
    localStorage.setItem('rxBuilderSave_v2', JSON.stringify({ patient: { name: 'Maria Santos' }, items: [] }));
    localStorage.setItem('rxSignatureData', 'data:image/png;base64,iVBORw0KGgo=');
    await new Promise((resolve) => (indexedDB.open('rxBuilderDB').onsuccess = resolve));
  });
  const before = await kept(page);
  // Today's app may log its own complaints about the drug server.
  watched.length = 0;

  server.state.root = dist;
  await page.reload();
  await ready(page);
  await expect.poll(() => cacheNames(page), { timeout: 30_000 }).toMatch(/^rx-expo-\w+$/);
  await page.reload();
  await ready(page);
  await expect(banner(page)).toBeHidden();
  expect(await kept(page)).toEqual(before);

  server.state.root = earlier;
  // The earlier app's worker then takes over once the files are there, and before the page on screen has started.
  if (slow) await page.addInitScript(() => {
    if (sessionStorage.getItem('slowed')) return;
    sessionStorage.setItem('slowed', 'yes');
    const wait = () => {
      for (const end = performance.now() + 2500; performance.now() < end; );
    };
    document.addEventListener('readystatechange', wait, { once: true });
  });
  await page.reload();
  await expect.poll(() => cacheNames(page), { timeout: 30_000 }).not.toContain('rx-expo-');
  // The new app may still be on screen: it offers the reload rather than doing it.
  if (!(await oldApp.count())) await page.getByRole('button', { name: 'Reload' }).click();
  await expect(oldApp).toBeAttached();
  await page.reload();
  await expect(oldApp).toBeAttached();
  const after = await kept(page);
  expect(after.signature).toBe(before.signature);
  expect(after.draft).toContain('Maria Santos');
  expect(after.drugCache).toEqual(before.drugCache);
  watched.length = 0;

  // And forward once more.
  server.state.root = dist;
  await page.reload();
  await ready(page);
  await expect.poll(() => cacheNames(page), { timeout: 30_000 }).toMatch(/^rx-expo-\w+$/);
  // Leaving today's app breaks off the fonts it was still reading, which it reports. So it does when GitHub, which it asks for a date, turns it away.
  watched.splice(0, watched.length, ...watched.filter((text) => !/^(Export fonts failed to load|Failed to fetch GitHub last updated date)/.test(text)));
  server.close();
});

test('a new version waits for a tap and keeps the form', async ({ page, context }) => {
  const later = laterBuild();
  const server = await site(dist);
  const isLater = () => page.evaluate(() => !!(window as { __laterBuild?: boolean }).__laterBuild);
  await page.addInitScript(() => localStorage.setItem('rx-expo-tour', 'seen'));
  await page.goto(server.url);
  await ready(page);
  await controlled(page);
  const other = await context.newPage();
  await other.goto(`${server.url}#about-app`);
  await controlled(other);
  await toForm(page);
  await page.getByLabel('Patient name').fill('Juan');
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));

  server.state.root = later;
  await other.getByRole('button', { name: 'Check for updates' }).click();
  await expect(banner(other)).toBeVisible();
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())!.waiting);
  // The message would move the form, so it waits until the field is left.
  await page.getByLabel('Patient name').pressSequentially(' Dela Cruz', { delay: 30 });
  await expect(banner(page)).toBeHidden();
  await page.getByLabel('Patient name').blur();
  await expect(banner(page)).toBeVisible();
  expect(await page.evaluate(() => (window as { sameDocument?: boolean }).sameDocument)).toBe(true);
  expect(await isLater()).toBe(false);
  await shot(page, 'update');

  await page.getByRole('button', { name: 'Reload' }).click();
  await expect.poll(() => isLater().catch(() => false)).toBe(true);
  await toForm(page);
  await expect(page.getByLabel('Patient name')).toHaveValue('Juan Dela Cruz');
  await expect(banner(page)).toBeHidden();
  // The other tab was not reloaded under its reader.
  await expect(banner(other)).toBeVisible();
  server.close();
});
