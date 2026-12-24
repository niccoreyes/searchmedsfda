import { expect, test as base, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type {} from '../src/bench.web';

const SERVER = 'https://tx.fhirlab.net/**';
const QUERIES = ['para', 'amox', 'amlo exfo', 'losartan 50', 'neozep', 'cefuroxime', 'met', 'insulin', 'zzzz', 'salbutamol neb'];

const summary = (version: string, count: number) => ({
  resourceType: 'CodeSystem', status: 'active', content: 'complete', version, count,
});

/** Fails on script errors and on any request to a place the app has no business with. */
const test = base.extend<{ watched: void }>({
  watched: [
    async ({ page, context }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error' && !/ERR_|Failed to load resource|access control|Load failed/i.test(message.text())) problems.push(message.text());
      });
      page.on('request', (request) => {
        const { protocol, hostname } = new URL(request.url());
        if (protocol.startsWith('http') && !['localhost', 'tx.fhirlab.net'].includes(hostname)) problems.push(request.url());
      });
      await context.route(SERVER, (route) => route.fulfill({ json: summary('2026.12.10.0810', 65476), headers: { 'Access-Control-Allow-Origin': '*' } }));
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const isPhone = (page: Page) => page.viewportSize()!.width < 960;
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png` });

async function open(page: Page) {
  await page.goto('/');
  await expect(page.getByText(/65,475 drugs/)).toBeVisible();
}

async function toForm(page: Page) {
  if (isPhone(page)) await page.getByRole('button', { name: /^Prescription/ }).click();
  await expect(page.getByLabel('Patient name')).toBeVisible();
}

async function fill(page: Page) {
  await page.getByLabel('Search drugs').fill('amlo exfo');
  await page.getByRole('button', { name: /^Add / }).first().click();
  await page.getByLabel('Search drugs').fill('salbutamol neb');
  await expect(page.getByText(/found/)).toBeVisible();
  await page.getByRole('button', { name: /^Add Salbutamol/i }).first().click();
  await toForm(page);
  for (const [label, value] of Object.entries({
    'Patient name': 'Sample Patiño', Age: '34', 'Patient address': '12 Example Street, Sample City',
    'Quantity 1': '30', 'Sig 1': '1 tablet once a day', 'Quantity 2': '10', 'Sig 2': '1 nebule every 6 hours as needed',
    'Doctor name': 'Juana Sample, MD', Specialty: 'General Medicine', 'Clinic address': '1 Example Clinic, Sample City',
    Email: 'doctor@example.com', Phone: '000 000 0000', 'Licence number': '0012345', 'PTR number': '0067890',
  })) await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByRole('radio', { name: 'Female' }).click();
  await expect(page.getByRole('radio', { name: 'Female' })).toBeChecked();
  await page.getByLabel('Date').fill('2026-12-24');
  await sign(page);
}

async function sign(page: Page) {
  const pad = page.getByRole('img', { name: /Signature pad/ });
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.6);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) {
    await page.mouse.move(box.x + box.width * (0.2 + i * 0.014), box.y + box.height * (0.55 + 0.3 * Math.sin(i / 2.5)));
  }
  await page.mouse.up();
  await expect(page.getByRole('img', { name: 'Signature pad, signed' })).toBeVisible();
}

test('searches, writes, saves, prints and exports a prescription', async ({ page }) => {
  await open(page);
  await page.getByLabel('Search drugs').fill('para');
  await expect(page.getByText(/found, first 50 shown/)).toBeVisible();
  await shot(page, '1-search');
  await fill(page);
  await shot(page, '2-form');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();

  await page.getByRole('button', { name: 'View page' }).click();
  await expect(page.locator('iframe').contentFrame().getByText('JUANA SAMPLE, MD', { exact: true })).toBeVisible();
  const frame = (await page.locator('iframe').boundingBox())!;
  expect(frame.height / frame.width).toBeCloseTo(1999 / 1545, 2);
  await shot(page, '3-page');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save picture' }).click();
  const picture = await download;
  expect(picture.suggestedFilename().normalize()).toBe('rx-Sample_Patiño-2026-12-24.png');
  const path = `e2e/screenshots/${test.info().project.name}-4-export.png`;
  await picture.saveAs(path);
  const png = readFileSync(path);
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1545, 1999]);

  await page.evaluate(() => { window.print = () => { (window as { printed?: boolean }).printed = true; }; });
  await page.getByRole('button', { name: 'Print' }).click();
  await page.waitForFunction(() => (window as { printed?: boolean }).printed);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#rx-print').getByText('JUANA SAMPLE, MD', { exact: true })).toBeVisible();
  await expect(page.locator('#root')).toBeHidden();
  if (test.info().project.name === 'chromium-desktop') {
    const pdf = await page.pdf({ path: 'e2e/screenshots/print.pdf', preferCSSPageSize: true });
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  }
  await page.emulateMedia({ media: null });

  await page.reload();
  await page.getByRole('button', { name: 'Saved', exact: true }).click();
  await expect(page.getByText('Sample Patiño')).toBeVisible();
  await page.getByRole('button', { name: 'Open Sample Patiño' }).click();
  await expect(page.getByLabel('Sig 1')).toHaveValue('1 tablet once a day');
  await expect(page.getByLabel('Doctor name')).toHaveValue('Juana Sample, MD');
});

test('works after a reload with the server gone', async ({ page, context }) => {
  await open(page);
  await fill(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Every request that still reaches the network fails, including those the worker makes.
  await context.setOffline(true);
  await page.goto('/');
  await expect(page.getByText(/65,475 drugs/)).toBeVisible();
  await page.getByLabel('Search drugs').fill('neozep');
  await expect(page.getByText(/\d+ found/)).toBeVisible();
  await toForm(page);
  await expect(page.getByLabel('Patient name')).toHaveValue('Sample Patiño');
  await page.getByRole('button', { name: 'Saved', exact: true }).click();
  await page.getByRole('button', { name: 'Open Sample Patiño' }).click();
  await page.getByRole('button', { name: 'View page' }).click();
  await expect(page.locator('iframe').contentFrame().getByText('JUANA SAMPLE, MD', { exact: true })).toBeVisible();
  await shot(page, '5-offline');
});

test('measurement hooks', async ({ page }) => {
  await open(page);
  const outcome = await page.evaluate(async (queries) => {
    const bench = window.__rxBench!;
    const searches: Record<string, { ms: number; total: number; first: string[] }> = {};
    for (const query of queries) searches[query] = await bench.search(query);
    const before = await bench.countPatients();
    const saved = [await bench.savePatient(1), await bench.savePatient(2)];
    return {
      searches, saved, added: (await bench.countPatients()) - before, png: await bench.exportPng(),
      marks: ['rx-shell', 'rx-ready'].map((name) => performance.getEntriesByName(name).map((m) => m.startTime)),
    };
  }, QUERIES);
  expect(outcome.marks.map((m) => m.length)).toEqual([1, 1]);
  expect(outcome.added).toBe(2);
  expect(outcome.png).toMatchObject({ width: 1545, height: 1999 });
  expect(outcome.searches.zzzz).toMatchObject({ total: 0, first: [] });
  expect(outcome.searches.para!.first).toHaveLength(50);
  console.log(test.info().project.name, JSON.stringify({
    marks: outcome.marks, png: outcome.png, saved: outcome.saved,
    searches: Object.fromEntries(Object.entries(outcome.searches).map(([q, r]) => [q, [r.ms, r.total]])),
  }));
});

test('typing keeps every letter and the focus', async ({ page }) => {
  await open(page);
  const search = page.getByLabel('Search drugs');
  await search.tap?.().catch(() => search.click());
  await search.focus();
  await page.keyboard.type('losartan 50', { delay: 15 });
  await expect(search).toHaveValue('losartan 50');
  await expect(search).toBeFocused();
  await expect(page.getByText(/\d+ found/)).toBeVisible();
  // Smaller text makes iPhones zoom the page in when a field gets the cursor.
  const sizes = await page.locator('input').evaluateAll((all) => all.map((i) => parseFloat(getComputedStyle(i).fontSize)));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await toForm(page);
  await page.getByLabel('Patient name').focus();
  await page.keyboard.type('Sample Person', { delay: 15 });
  await expect(page.getByLabel('Patient name')).toHaveValue('Sample Person');
  // Enter, which phones show as Next, moves on; Tab does too.
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Age', { exact: true })).toBeFocused();
  await page.keyboard.type('41');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Age', { exact: true })).toHaveValue('41');
  await expect(page.getByLabel('Age', { exact: true })).not.toBeFocused();
  // The unfinished form survives a reload.
  await page.reload();
  await expect(page.getByLabel('Patient name')).toHaveValue('Sample Person');
});

/** The app with its drug server swapped for one under test control, since WebKit cannot intercept a worker's requests. */
async function serveWithDrugServer(answer: (summaryOnly: boolean) => object | undefined) {
  const server = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url!, 'http://x');
    if (pathname === '/drug-server') {
      const body = answer(searchParams.has('_summary'));
      response.writeHead(body ? 200 : 503).end(JSON.stringify(body ?? {}));
      return;
    }
    const file = `dist${pathname === '/' ? '/index.html' : pathname}`;
    if (file.includes('..') || !existsSync(file)) return void response.writeHead(404).end();
    const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.html') ? 'text/html' : 'application/octet-stream';
    response.setHeader('Content-Type', type);
    const bytes = readFileSync(file);
    response.end(
      file.endsWith('.js')
        ? bytes.toString().replaceAll('https://tx.fhirlab.net/fhir/CodeSystem/TestPHFDACPRCS', '/drug-server')
        : bytes,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://localhost:${port}/`, close: () => server.close() };
}

test('takes a newer drug list and keeps the old one when that fails', async ({ page }) => {
  const concept = [{ code: 'ROOT', concept: [{ code: 'NEW-1', display: 'Newbrand', property: [{ code: 'genericName', valueString: 'Newdrug' }] }] }];
  let state: 'cut off' | 'complete' | 'down' = 'cut off';
  const site = await serveWithDrugServer((summaryOnly) => {
    if (state === 'down') return undefined;
    if (summaryOnly || state === 'complete') return { ...summary('2027.1.1.0000', 2), ...(!summaryOnly && { concept }) };
    return { ...summary('2027.1.1.0000', 900), concept };
  });
  await page.goto(site.url);
  await expect(page.getByText(/Could not check for a newer list/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/65,475 drugs/)).toBeVisible();
  state = 'complete';
  await page.reload();
  await expect(page.getByText('1 drugs, list 2027.1.1.0000')).toBeVisible({ timeout: 15_000 });
  await page.getByLabel('Search drugs').fill('newbrand');
  await expect(page.getByText('1 found')).toBeVisible();
  state = 'down';
  await page.reload();
  await expect(page.getByText('1 drugs, list 2027.1.1.0000')).toBeVisible();
  site.close();
});
