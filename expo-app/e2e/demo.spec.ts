import { expect, test as base, type Page, type Request } from '@playwright/test';

import { setPassphrase } from './passphrase';
import { SmartServer } from './smartServer';

// In WebKit, requests from a page with an offline worker cannot be answered by the test.
base.use({ serviceWorkers: 'block' });

const DEMO = 'https://launch.smarthealthit.org';
const REAL = ['Maria', 'Reyes', 'Lipa', 'Losartan', 'Dela Cruz', '0012345'];

/** The public test server is played by one of our own, and everything that leaves the browser is written down. */
const test = base.extend<{ ehr: SmartServer; left: Request[] }>({
  ignoreHTTPSErrors: true,
  left: async ({}, use) => use([]),
  ehr: [
    async ({ page, context, baseURL, left }, use) => {
      const problems: string[] = [];
      const ehr = await new SmartServer(baseURL!).start();
      context.on('request', (request) => {
        const { origin, protocol } = new URL(request.url());
        if (protocol.startsWith('http') && origin !== new URL(baseURL!).origin) left.push(request);
      });
      page.on('pageerror', (error) => !/ResizeObserver loop/.test(String(error)) && problems.push(String(error)));
      page.on('console', (message) => /secret-|Santos|Maria|Reyes/.test(message.text()) && problems.push(`Logged: ${message.text()}`));
      await context.route('https://tx.fhirlab.net/**', (route) => route.fulfill({ json: { resourceType: 'CodeSystem', version: '2026.12.10.0810', count: 65476 }, headers: { 'Access-Control-Allow-Origin': '*' } }));
      await context.route(`${DEMO}/**`, async (route) => {
        const url = new URL(route.request().url());
        ehr.as = `${DEMO}${/^.*\/fhir/.exec(url.pathname)?.[0] ?? new URL(ehr.iss).pathname}`;
        ehr.signInAt = DEMO;
        const response = await route.fetch({ url: ehr.origin + url.pathname.replace(/^\/v\/r4\/(sim\/[^/]+\/)?/, '/') + url.search });
        await route.fulfill({ response });
      });
      await use(ehr);
      await ehr.stop();
      expect(problems).toEqual([]);
      expect(ehr.mistakes).toEqual([]);
      // Whatever a test did, nothing about a real patient or the doctor went out.
      for (const request of left) {
        const all = `${decodeURIComponent(request.url())} ${request.postData() ?? ''}`;
        expect(REAL.filter((text) => all.includes(text))).toEqual([]);
      }
    },
    { auto: true },
  ],
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });
const bar = (page: Page) => page.getByText(/^Demo, with the made-up patient Ana Santos\. This is a public test server\./);
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-demo-${name}.png`, animations: 'disabled' });
const draft = (page: Page) => page.evaluate(() => localStorage.getItem('rx-expo-draft'));
const orders = (left: Request[]) => left.filter((request) => request.method() === 'POST' && !request.url().endsWith('/token'));

async function writeReal(page: Page, name = 'Maria Reyes') {
  await page.goto('/#rx');
  if (!(await field(page, 'Prescriber name').isVisible())) await button(page, 'Add your details').click();
  await field(page, 'Prescriber name').fill('Juan Dela Cruz, MD');
  await field(page, 'PRC number').fill('0012345');
  await field(page, 'Patient name').fill(name);
  await field(page, 'Patient address').fill('Lipa City');
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill('Losartan');
}
async function openDemo(page: Page) {
  await page.evaluate(() => (location.hash = 'about-record'));
  await expect(page.getByText(/This is a public test server\. Anyone can read what you send\. Do not enter real patient details\./)).toBeVisible();
  await button(page, 'Try with a demo record').click();
  await page.getByRole('link', { name: 'Allow' }).click();
  await page.waitForURL(/ehr\.html/);
  await page.evaluate(() => (location.hash = 'rx'));
  await expect(bar(page)).toBeVisible();
}
async function addZinc(page: Page) {
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill('Zinc oxide');
}
async function leaveDemo(page: Page) {
  await button(page, 'Leave the demo').click();
  await page.waitForURL(/\/#rx$/);
}
async function sees(page: Page, name = 'Maria Reyes') {
  await expect(field(page, 'Patient name')).toHaveValue(name);
  await expect(page.getByRole('group', { name: 'Medicine 1' })).toContainText('Losartan');
}

test('the demo has a form of its own, shows all that is sent, and gives the real form back unchanged', async ({ page, ehr, left }) => {
  await writeReal(page);
  const before = await draft(page);
  await openDemo(page);
  await expect(field(page, 'Patient name')).toHaveValue('Ana Santos');
  await expect(page.getByText(/Maria|Reyes|Losartan|Dela Cruz/)).toHaveCount(0);
  await expect(button(page, 'Save')).toHaveCount(0);
  await expect(button(page, 'Saved patients')).toHaveCount(0);
  await addZinc(page);
  await field(page, 'Sig 1').fill('Apply twice a day');
  await field(page, 'Additional notes').fill('A private thought');
  await expect(page.getByText('Demo with a made-up patient. Anyone can read what you send.')).toBeInViewport();
  await shot(page, 'form');

  await button(page, 'Send to the record').click();
  const question = sheet(page, 'Send to the record?');
  for (const text of ['This is a public test server. Anyone can read what you send. Do not enter real patient details.', DEMO, 'Ana Santos', '12 Example Street, Manila', 'Zinc oxide', 'Sig: Apply twice a day', 'Your notes, your name and your signature are not sent.']) await expect(question).toContainText(text);
  await shot(page, 'send');
  await button(page, 'Cancel').click();
  expect(orders(left)).toEqual([]);
  // The question comes every time.
  await button(page, 'Send to the record').click();
  await button(page, 'Send 1 order').click();
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  await button(page, 'Done').click();
  expect(ehr.orders).toHaveLength(1);
  expect(JSON.stringify(ehr.orders)).not.toContain('private');

  // Loading the page again costs the demo form only.
  await page.reload();
  await expect(bar(page)).toBeVisible();
  await expect(field(page, 'Generic name 1')).toHaveCount(0);
  expect(await draft(page)).toBe(before);
  await leaveDemo(page);
  await sees(page);
  expect(await draft(page)).toBe(before);
  await expect(button(page, 'Send to the record')).toHaveCount(0);
  expect(orders(left)).toHaveLength(1);
});

test('a changed demo patient is not sent, whatever was changed', async ({ page, left }) => {
  await page.goto('/#rx');
  await openDemo(page);
  await addZinc(page);
  const change = {
    name: () => field(page, 'Patient name').fill('Somebody Else'),
    address: () => field(page, 'Patient address').fill('Another place'),
    age: () => field(page, 'Age').fill('7'),
    sex: () => page.getByRole('radio', { name: 'Male', exact: true }).click(),
  };
  for (const edit of Object.values(change)) {
    await edit();
    await button(page, 'Send to the record').click();
    await expect(page.getByText(/^Not sent\. The demo only sends for its made-up patient, exactly as given\./)).toBeVisible();
    await expect(sheet(page, 'Send to the record?')).toHaveCount(0);
    await button(page, 'Use the demo patient').click();
    await expect(field(page, 'Patient name')).toHaveValue('Ana Santos');
    await expect(button(page, 'Use the demo patient')).toHaveCount(0);
  }
  expect(orders(left)).toEqual([]);
  await button(page, 'New prescription').click();
  await button(page, 'Clear and start new').click();
  await addZinc(page);
  await field(page, 'Patient name').fill('Ana Santos');
  await button(page, 'Send to the record').click();
  await expect(sheet(page, 'Send to the record?')).toHaveCount(0);
  expect(orders(left)).toEqual([]);
});

/** Everything that is stored on this device, apart from the sign-in and when it was last used. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const all: Record<string, unknown> = { draft: localStorage.getItem('rx-expo-draft') };
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const request = indexedDB.open(name!);
        request.onsuccess = () => resolve(request.result);
      });
      for (const store of db.objectStoreNames) {
        const values = await new Promise<unknown[]>((resolve) => {
          const request = db.transaction(store).objectStore(store).getAll();
          request.onsuccess = () => resolve(request.result);
        });
        all[`${name} ${store}`] = JSON.stringify(values, (_key, value: unknown) =>
          value instanceof ArrayBuffer ? [...new Uint8Array(value)] : ArrayBuffer.isView(value) ? [...new Uint8Array(value.buffer, value.byteOffset, value.byteLength)] : value instanceof CryptoKey ? 'key' : value,
        );
      }
      db.close();
    }
    return all;
  });

test('saved patients cannot be opened in the demo and are the same after it', async ({ page, left }) => {
  await writeReal(page);
  await button(page, 'Save').click();
  await setPassphrase(page);
  await expect(page.getByText(/^Saved on this device\. Maria Reyes/)).toBeVisible();
  for (const name of ['Jose Reyes', 'Niña Reyes']) {
    await button(page, 'New prescription').click();
    await field(page, 'Patient name').fill(name);
    await button(page, 'Custom medicine, not in the list').click();
    await field(page, 'Generic name 1').fill('Losartan');
    await button(page, 'Save').click();
    await expect(page.getByText(`Saved on this device. ${name}, 1 medicine.`)).toBeVisible();
  }
  await field(page, 'Patient address').fill('1 Sample Road');
  await button(page, 'Lock saved patients').click();
  await expect(page.getByText(/unfinished form is locked away/)).toBeVisible();
  const before = await stored(page);
  expect(Object.keys(before).length).toBeGreaterThan(2);

  await openDemo(page);
  await expect(page.getByText(/locked away/)).toHaveCount(0);
  await page.evaluate(() => (location.hash = 'saved'));
  await expect(page.getByText('Not open during the demo')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.evaluate(() => (location.hash = 'rx'));
  await addZinc(page);
  await button(page, 'Send to the record').click();
  await button(page, 'Send 1 order').click();
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  await button(page, 'Done').click();
  await leaveDemo(page);
  await expect(page.getByText(/unfinished form is locked away/)).toBeVisible();
  expect(await stored(page)).toEqual(before);
  expect(orders(left)).toHaveLength(1);
});

test('the same address typed by hand is the demo too', async ({ page, left }) => {
  await writeReal(page);
  const before = await draft(page);
  await page.evaluate(() => (location.hash = 'about-record'));
  await button(page, 'Connect to a health record').click();
  await field(page, 'FHIR server address').fill('launch.smarthealthit.org/v/r4/fhir');
  await button(page, 'Continue').click();
  await page.getByRole('link', { name: 'Allow' }).click();
  await page.waitForURL(/ehr\.html/);
  await page.evaluate(() => (location.hash = 'rx'));
  await expect(bar(page)).toBeVisible();
  await expect(page.getByText(/Maria|Losartan/)).toHaveCount(0);
  await leaveDemo(page);
  await sees(page);
  expect(await draft(page)).toBe(before);
  expect(orders(left)).toEqual([]);
});

test('closing the page, the clock and the lock end the demo and keep the real form', async ({ page, context, ehr }) => {
  await writeReal(page);
  const before = await draft(page);
  await openDemo(page);
  await addZinc(page);
  const other = await context.newPage();
  await other.goto('/#rx');
  await sees(other);
  await other.close();
  await page.close();
  const again = await context.newPage();
  await again.goto('/#rx');
  await sees(again);
  expect(await draft(again)).toBe(before);

  ehr.expiresIn = 5;
  await openDemo(again);
  await addZinc(again);
  await expect(again.getByText('The demo has ended. Your own form is back, as you left it.')).toBeVisible({ timeout: 15_000 });
  await sees(again);
  await expect(bar(again)).toHaveCount(0);
  await again.reload();
  await sees(again);
});

test('what another tab writes during the demo is there afterwards', async ({ page, context }) => {
  await writeReal(page);
  await openDemo(page);
  const other = await context.newPage();
  await other.goto('/#rx');
  await field(other, 'Patient name').fill('Jose Reyes');
  await other.close();
  await addZinc(page);
  await expect(page.getByText(/^Another tab changed/)).toHaveCount(0);
  await leaveDemo(page);
  await sees(page, 'Jose Reyes');
});

test('without the test server it says so and nothing changes', async ({ page, context }) => {
  await writeReal(page);
  const before = await draft(page);
  await context.unroute(`${DEMO}/**`);
  await context.route(`${DEMO}/**`, (route) => route.abort());
  await page.evaluate(() => (location.hash = 'about-record'));
  await button(page, 'Try with a demo record').click();
  await expect(page.getByText(/^SMART Health IT demo did not answer\./)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => (location.hash = 'rx'));
  await sees(page);
  expect(await draft(page)).toBe(before);
});

test('pages and copied text of the demo are marked', async ({ page }) => {
  await page.goto('/#rx');
  await openDemo(page);
  await addZinc(page);
  await button(page, 'View page').click();
  // The page on screen, and its copy for paper.
  const pages = page.locator('.rx-page');
  await expect(pages.first()).toContainText('Zinc oxide');
  for (const one of await pages.all()) await expect(one.getByText('DEMO: NOT A PRESCRIPTION OR LAB REQUEST')).toHaveCount(2);
  await shot(page, 'page');
  await page.evaluate(() => (location.hash = 'rx'));
  await page.evaluate(() => {
    const scope = window as unknown as { copied: string };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => void (scope.copied = text) } });
  });
  await button(page, 'Copy as text').click();
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toMatch(/^DEMO: NOT A PRESCRIPTION/);
  await leaveDemo(page);
  await button(page, 'View page').click();
  await expect(page.locator('.rx-page').first()).toBeVisible();
  await expect(page.getByText(/DEMO/)).toHaveCount(0);
});
