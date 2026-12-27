import { expect, test as base, type Page } from '@playwright/test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type {} from '../src/bench.web';
import { setPassphrase, unlock } from './passphrase';

const SERVER = 'https://tx.fhirlab.net/**';
/** A date the doctor chose, unlike the day the tests run on. */
const PICKED = '2030-01-31';
const QUERIES = ['para', 'amox', 'amlo exfo', 'losartan 50', 'neozep', 'cefuroxime', 'met', 'insulin', 'zzzz', 'salbutamol neb'];

const summary = (version: string, count: number) => ({
  resourceType: 'CodeSystem', status: 'active', content: 'complete', version, count,
});

/** Fails on script errors and on any request to a place the app has no business with. */
const test = base.extend<{ watched: void }>({
  watched: [
    async ({ page, context }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => !/ResizeObserver loop/.test(String(error)) && problems.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error' && !/ERR_|Failed to load resource|access.control|Load failed/i.test(message.text())) problems.push(message.text());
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

const isPhone = (page: Page) => page.viewportSize()!.width < 840;
const localToday = (page: Page) => page.evaluate(() => new Date().toLocaleDateString('en-CA'));
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${name}.png` });

async function open(page: Page) {
  await page.goto('/');
  await expect(page.getByText(/^6\d,\d{3} drugs/)).toBeVisible();
}

/** Tabs are links; the Rx one also speaks how many medicines there are. */
const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) });
const about = (page: Page) => tab(page, 'About');

async function toForm(page: Page) {
  if (!isPhone(page)) return;
  const side = page.getByRole('tab', { name: /^Prescription/ });
  if (!(await side.isVisible())) await tab(page, 'Rx').click();
  await side.click();
  await expect(page.getByLabel('Patient name')).toBeVisible();
}

async function toSaved(page: Page) {
  await toForm(page);
  await page.getByRole('button', { name: 'Saved patients' }).click();
}

async function fill(page: Page) {
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('amlo exfo');
  await page.getByRole('button', { name: /^Add to Rx/ }).first().click();
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('salbutamol neb');
  await expect(page.getByText(/found/)).toBeVisible();
  await page.getByRole('button', { name: /^Add to Rx: Salbutamol/i }).first().click();
  await toForm(page);
  await page.getByRole('button', { name: 'Add your details' }).click();
  for (const [label, value] of Object.entries({
    'Patient name': 'Maria Santos Patiño', Age: '34', 'Patient address': '12 Example Street, Sample City',
    'Quantity 1': '30', 'Sig 1': '1 tablet once a day', 'Quantity 2': '10', 'Sig 2': '1 nebule every 6 hours as needed',
    'Prescriber name': 'Juan Dela Cruz, MD', Specialty: 'General Medicine', 'Clinic name': 'Example Clinic', 'Clinic address': '1 Example Clinic, Sample City',
    Email: 'doctor@example.com', Phone: '000 000 0000', 'PRC number': '0012345', 'PTR number': '0067890', 'S2 number': 'S2-01',
  })) await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByRole('radio', { name: 'Female' }).check();
  await expect(page.getByRole('radio', { name: 'Female' })).toBeChecked();
  await page.getByLabel('Date').fill(PICKED);
  await sign(page);
}

async function sign(page: Page) {
  await page.getByRole('button', { name: 'Sign', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Sign' });
  await expect(panel.getByRole('button', { name: 'Use signature' })).toBeDisabled();
  const box = (await panel.getByRole('img', { name: 'Signature area, empty' }).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.6);
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) {
    await page.mouse.move(box.x + box.width * (0.2 + i * 0.014), box.y + box.height * (0.55 + 0.3 * Math.sin(i / 2.5)));
  }
  await page.mouse.up();
  await expect(panel.getByRole('img', { name: 'Signature area, signed' })).toBeVisible();
  await panel.getByRole('button', { name: 'Use signature' }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByRole('img', { name: 'Your signature' })).toBeVisible();
}

test('searches, writes, saves, prints and exports a prescription', async ({ page }) => {
  await open(page);
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('para');
  await expect(page.getByText(/^[\d,]+ found$/)).toBeVisible();
  await shot(page, '1-search');
  await fill(page);
  await shot(page, '2-form');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await setPassphrase(page);
  await expect(page.getByText('Saved on this device.')).toBeVisible();

  await page.getByRole('button', { name: 'View page' }).click();
  await expect(page.getByRole('main').getByText('JUAN DELA CRUZ, MD', { exact: true }).first()).toBeVisible();
  const frame = (await page.getByRole('group', { name: 'Prescription page' }).boundingBox())!;
  expect(frame.height / frame.width).toBeCloseTo(1999 / 1545, 2);
  await shot(page, '3-page');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save picture' }).click();
  const picture = await download;
  expect(picture.suggestedFilename().normalize()).toBe(`rx-Maria_Santos_Patiño-${await localToday(page)}.png`);
  const path = `e2e/screenshots/${test.info().project.name}-4-export.png`;
  await picture.saveAs(path);
  const png = readFileSync(path);
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([3090, 3998]);

  await page.evaluate(() => { window.print = () => { (window as { printed?: boolean }).printed = true; }; });
  await page.getByRole('button', { name: 'Print' }).click();
  await page.waitForFunction(() => (window as { printed?: boolean }).printed);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#rx-print').getByText('JUAN DELA CRUZ, MD', { exact: true }).first()).toBeVisible();
  await expect(page.locator('#root')).toBeHidden();
  if (test.info().project.name === 'chromium-desktop') {
    const pdf = await page.pdf({ path: 'e2e/screenshots/print.pdf', preferCSSPageSize: true });
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  }
  await page.emulateMedia({ media: null });

  await page.reload();
  // Opening the app again starts from today, and the prescriber is one line.
  const today = await localToday(page);
  await page.getByRole('button', { name: 'Back to the form' }).click();
  await toSaved(page);
  await unlock(page);
  await expect(page.getByText('Maria Santos Patiño')).toBeVisible();
  await page.getByRole('button', { name: /^Repeat Maria Santos Patiño/ }).click();
  await expect(page.getByLabel('Sig 1', { exact: true })).toHaveValue('1 tablet once a day');
  await expect(page.getByLabel('Date')).toHaveValue(today);
  await expect(page.getByText('Example Clinic · PRC 0012345')).toBeVisible();
  await page.getByRole('button', { name: 'Edit prescriber' }).click();
  await expect(page.getByLabel('Prescriber name')).toHaveValue('Juan Dela Cruz, MD');
  await expect(page.getByLabel('S2 number')).toHaveValue('S2-01');
});

test('works after a reload with the server gone', async ({ page, context }) => {
  await open(page);
  await fill(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await setPassphrase(page);
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Every request that still reaches the network fails, including those the worker makes.
  await context.setOffline(true);
  await page.goto('/');
  await expect(page.getByText(/^6\d,\d{3} drugs/)).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('neozep');
  await expect(page.getByText(/\d+ found/)).toBeVisible();
  await toForm(page);
  await expect(page.getByLabel('Patient name')).toHaveValue('Maria Santos Patiño');
  await toSaved(page);
  await unlock(page);
  await page.getByRole('button', { name: /^Repeat Maria Santos Patiño/ }).click();
  await page.getByRole('button', { name: 'View page' }).click();
  await expect(page.getByRole('main').getByText('JUAN DELA CRUZ, MD', { exact: true }).first()).toBeVisible();
  await shot(page, '5-offline');
});

test('measurement hooks', async ({ page }) => {
  await open(page);
  await fill(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await setPassphrase(page);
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
  expect(outcome.png).toMatchObject({ width: 3090, height: 3998 });
  expect(outcome.searches.zzzz).toMatchObject({ total: 0, first: [] });
  expect(outcome.searches.para!.first).toHaveLength(50);
  console.log(test.info().project.name, JSON.stringify({
    marks: outcome.marks, png: outcome.png, saved: outcome.saved,
    searches: Object.fromEntries(Object.entries(outcome.searches).map(([q, r]) => [q, [r.ms, r.total]])),
  }));
});

test('typing keeps every letter and the focus', async ({ page }) => {
  await open(page);
  const search = page.getByRole('searchbox', { name: 'Search drugs' });
  await search.tap?.().catch(() => search.click());
  await search.focus();
  await page.keyboard.type('losartan 50', { delay: 15 });
  await expect(search).toHaveValue('losartan 50');
  await expect(search).toBeFocused();
  await expect(page.getByText(/\d+ found/)).toBeVisible();
  // Smaller text makes iPhones zoom the page in when a field gets the cursor.
  const sizes = await page.locator('input:not([type=radio], [type=checkbox])').evaluateAll((all) => all.map((i) => parseFloat(getComputedStyle(i).fontSize)));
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

test('Back in the browser and the tabs lead where they say', async ({ page }) => {
  await open(page);
  await about(page).click();
  await expect(page.getByRole('heading', { name: 'About Rx Builder' })).toBeVisible();
  await expect(about(page)).toHaveAttribute('aria-current', 'page');
  await tab(page, 'Rx').click();
  await expect(page.getByRole('searchbox', { name: 'Search drugs' })).toBeVisible();
  await toForm(page);
  await page.getByRole('button', { name: 'Saved patients' }).click();
  await expect(page.getByRole('heading', { name: 'Saved patients' })).toBeVisible();
  await expect(tab(page, 'Rx')).toHaveAttribute('aria-current', 'page');
  await page.goBack();
  await expect(page.getByRole('heading', { name: isPhone(page) ? 'No patient yet' : 'Prescription', exact: true })).toBeVisible();
  await page.goBack();
  if (isPhone(page)) {
    await expect(page.getByRole('tab', { name: 'Medicines' })).toHaveAttribute('aria-selected', 'true');
    await page.goBack();
  }
  await expect(page.getByRole('heading', { name: 'About Rx Builder' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('searchbox', { name: 'Search drugs' })).toBeVisible();
});

test('removing can be undone, starting over asks first', async ({ page }) => {
  await open(page);
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('neozep');
  await page.getByRole('button', { name: /^Add to Rx/ }).first().click();
  await expect(page.getByRole('status').getByText(/^Added /)).toBeVisible();
  await toForm(page);
  await page.getByLabel('Sig 1', { exact: true }).fill('1 tablet daily');
  await page.getByRole('button', { name: 'Remove medicine 1' }).click();
  await expect(page.getByText('No medicines yet')).toBeVisible();
  await page.getByRole('button', { name: /^Undo removing/ }).click();
  await expect(page.getByLabel('Sig 1', { exact: true })).toHaveValue('1 tablet daily');

  const ask = page.getByRole('button', { name: 'New prescription' });
  const question = page.getByRole('alertdialog', { name: 'Start a new prescription?' });
  await ask.click();
  await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(page.getByLabel('Sig 1', { exact: true })).toBeVisible();
  await ask.click();
  await question.getByRole('button', { name: 'Clear and start new' }).click();
  await expect(page.getByText('No medicines yet')).toBeVisible();
});

test('large text, dark appearance and the keyboard all work', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(15, 23, 42)');
  // What a reader who set their browser's text to 200% gets.
  await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  await toForm(page);
  for (const name of ['search', 'rx', 'saved', 'page', 'about']) {
    await page.goto(`/#${name}`);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name).toBe(true);
    await shot(page, `6-large-dark-${name}`);
  }
  await page.goto('/#rx');
  await page.getByRole('radio', { name: 'Female' }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('radio', { name: 'Female' })).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Male', exact: true })).toBeChecked();
});

/** The app with its drug server swapped for one under test control, since WebKit cannot intercept a worker's requests. */
async function serveWithDrugServer(answer: (summaryOnly: boolean) => object | undefined | Promise<object>) {
  const server = createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url!, 'http://x');
    if (pathname === '/drug-server') {
      const body = await answer(searchParams.has('_summary'));
      response.writeHead(body ? 200 : 503).end(JSON.stringify(body ?? {}));
      return;
    }
    const named = `dist${pathname}`;
    const file = existsSync(named) && statSync(named).isDirectory() ? `${named}/index.html` : named;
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
  await page.addInitScript(() => localStorage.setItem('rx-expo-tour', 'seen'));
  await page.goto(site.url);
  await expect(page.getByText(/Could not check for a newer list/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/^6\d,\d{3} drugs/)).toBeVisible();
  state = 'complete';
  await page.reload();
  await expect(page.getByText('1 drug, list 2027.1.1.0000')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('newbrand');
  await expect(page.getByText('1 found')).toBeVisible();
  state = 'down';
  await page.reload();
  await expect(page.getByText('1 drug, list 2027.1.1.0000')).toBeVisible();
  site.close();
});

test('wide screens show search and prescription together at either address, as one entry of the side bar', async ({ page }) => {
  test.skip(isPhone(page), 'Phones have a tab for each.');
  for (const address of ['/#search', '/#rx']) {
    await page.goto(address);
    await expect(page.getByRole('searchbox', { name: 'Search drugs' })).toBeVisible();
    await expect(page.getByLabel('Patient name')).toBeVisible();
    await expect(tab(page, 'Rx')).toHaveAttribute('aria-current', 'page');
    await expect(tab(page, 'Search')).toHaveCount(0);
  }
});

test('a tap on a card tells more and never adds; the button adds and takes off', async ({ page }) => {
  await open(page);
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('neozep');
  const card = page.getByRole('listitem').first();
  await expect(card).toContainText('Neozep');
  await card.click({ position: { x: 80, y: 20 } });
  const sheet = page.getByRole('dialog', { name: 'Medicine details' });
  await expect(sheet).toContainText('Neozep');
  await page.waitForTimeout(500);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(card.getByRole('button', { name: /^Add to Rx/ })).toBeVisible();
  await card.getByRole('button', { name: /^Add to Rx/ }).click();
  const added = card.getByRole('button', { name: /^Added, take off Rx/ });
  await expect(added).toBeVisible();
  await page.waitForTimeout(500);
  await added.click();
  await expect(added).toHaveCount(0);
  await page.waitForTimeout(500);
  await card.getByRole('button', { name: /^Add to Rx/ }).click();
  await toForm(page);
  await expect(page.getByRole('group', { name: /^Medicine \d/ })).toHaveCount(1);
});

test('the browser’s Print command prints the form as it is at that moment', async ({ page, browserName }) => {
  await open(page);
  await toForm(page);
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Patient name').fill('Sample Person');
  // Browsers announce printing with this event, here without opening the window.
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#root')).toBeHidden();
  await expect(page.locator('#rx-print')).toContainText('Sample Person');
  if (browserName === 'chromium') {
    const pdf = await page.pdf({ preferCSSPageSize: true });
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  }
});

test('a newer list never puts another medicine under the highlight of quick add', async ({ page }) => {
  const property = [{ code: 'genericName', valueString: 'Losartan Other' }];
  const concept = [{ code: 'ROOT', concept: [{ code: 'NEW-1', display: 'Newbrand', property }, { code: 'NEW-2', display: 'Newerbrand', property }] }];
  let release = () => {};
  const typed = new Promise<void>((resolve) => (release = resolve));
  const site = await serveWithDrugServer(async (summaryOnly) => {
    await typed;
    return { ...summary('2027.1.1.0000', 3), ...(!summaryOnly && { concept }) };
  });
  await page.goto(`${site.url}#rx`);
  const box = page.getByRole('combobox', { name: 'Find by name' });
  const options = page.getByRole('listbox', { name: 'Matches' }).getByRole('option');
  await box.fill('losartan');
  // The last row adds the words as typed.
  await expect(options).toHaveCount(11);
  await box.press('ArrowDown');
  await box.press('ArrowDown');
  const chosen = await options.nth(1).innerText();
  release();
  await expect(page.getByText('2 drugs, list 2027.1.1.0000')).toBeAttached({ timeout: 15_000 });
  await page.waitForTimeout(300);
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  expect(await options.nth(1).innerText()).toBe(chosen);
  await box.press('Enter');
  await expect(page.getByRole('group', { name: 'Medicine 1' })).not.toContainText('Newerbrand');
  // The next word is looked up in the new list.
  await box.fill('losartan');
  await expect(options).toHaveCount(3);
  site.close();
});
