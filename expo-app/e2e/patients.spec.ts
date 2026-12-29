import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type {} from '../src/bench.web';
import { fromMenu, PASSPHRASE, setPassphrase, unlock } from './passphrase';

const test = base.extend<{ watched: void }>({
  watched: [
    async ({ context }, use) => {
      const problems: string[] = [];
      context.on('page', watch);
      function watch(page: Page) {
        page.on('pageerror', (error) => !/ResizeObserver loop/.test(String(error)) && problems.push(String(error)));
        // Tests here reload at once, which breaks off files still loading. page.spec.ts covers the Print command.
        page.on('console', (message) => {
          if (['error', 'warning'].includes(message.type()) && !/ERR_|Failed to load resource|access.control|Load failed|preloaded|AsyncRequireError/i.test(message.text())) problems.push(message.text());
          if (/Maria|Santos|Zinc|sample words/.test(message.text())) problems.push(`Logged: ${message.text()}`);
        });
        page.on('request', (request) => {
          const { protocol, hostname } = new URL(request.url());
          if (request.method() !== 'GET' || (protocol.startsWith('http') && !['localhost', 'tx.fhirlab.net'].includes(hostname))) problems.push(request.url());
        });
      }
      await context.route('https://tx.fhirlab.net/**', (route) =>
        route.fulfill({ json: { resourceType: 'CodeSystem', version: '2026.12.10.0810', count: 65476 }, headers: { 'Access-Control-Allow-Origin': '*' } }),
      );
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-patients-${name}.png` });

async function toForm(page: Page) {
  await page.goto('/#rx');
  await expect(field(page, 'Patient name')).toBeVisible();
}

async function write(page: Page, name: string, medicine = 'Zinc oxide') {
  await field(page, 'Patient name').fill(name);
  await field(page, 'Patient address').fill('12 Example Street');
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill(medicine);
}

async function saveFirst(page: Page, name = 'Maria Santos') {
  await toForm(page);
  // The prescriber's fields are folded until something is typed there.
  if (!(await field(page, 'Prescriber name').isVisible())) await button(page, 'Add your details').click();
  await field(page, 'Prescriber name').fill('Juan Dela Cruz, MD');
  await field(page, 'PRC number').fill('0012345');
  await write(page, name);
  await button(page, 'Save').click();
  await setPassphrase(page);
  await expect(page.getByText(`Saved on this device. ${name}, 1 medicine.`)).toBeVisible();
}

/** A change after saving: the form is unfinished again. */
const change = (page: Page) => field(page, 'Patient address').fill('12 Example Street, corrected');

/** Every place where this site can store something, searched for each text. Returns where it was found. */
const findStored = (page: Page, texts: string[]) =>
  page.evaluate(async (wanted) => {
    const found: string[] = [];
    let looked = 0;
    const look = (place: string, value: unknown) => {
      looked++;
      const parts: string[] = [];
      const walk = (v: unknown) => {
        if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) {
          const bytes = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
          parts.push(new TextDecoder('latin1').decode(bytes), new TextDecoder().decode(bytes), new TextDecoder('utf-16').decode(bytes));
        } else if (v && typeof v === 'object') Object.entries(v).forEach(([k, inner]) => (parts.push(k), walk(inner)));
        else parts.push(String(v));
      };
      walk(value);
      const all = parts.join('\n');
      for (const text of wanted) if (all.includes(text) || all.includes(encodeURIComponent(text)) || all.includes(btoa(text).slice(0, -4))) found.push(`${place}: ${text}`);
    };
    for (const [name, area] of [['localStorage', localStorage], ['sessionStorage', sessionStorage]] as const) for (const key of Object.keys(area)) look(`${name} ${key}`, [key, area.getItem(key)]);
    look('address', [location.href, history.state, document.cookie, document.title]);
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name!);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      for (const store of db.objectStoreNames) {
        const values = await new Promise<unknown[]>((resolve) => {
          const request = db.transaction(store).objectStore(store).getAll();
          request.onsuccess = () => resolve(request.result);
        });
        look(`IndexedDB ${name} ${store}`, values);
      }
      db.close();
    }
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) look(`cache ${request.url}`, [request.url, await (await cache.match(request))!.arrayBuffer()]);
    }
    return { found, looked };
  }, texts);

const SECRETS = ['Maria', 'Santos', '12 Example Street', 'Zinc oxide', PASSPHRASE];

test('the first Save explains the passphrase, checks it and then finishes the save', async ({ page }) => {
  await toForm(page);
  await write(page, 'Maria Santos');
  await button(page, 'View page').click();
  await expect(page.getByRole('main').locator('svg.rx-page').getByText('Maria Santos')).toBeVisible();
  await page.goBack();

  await button(page, 'Save').click();
  const setUp = sheet(page, 'Protect saved patients');
  await expect(setUp.getByText(/cannot be recovered/)).toBeVisible();
  await expect(field(page, 'Passphrase')).toBeFocused();
  await expect(field(page, 'Passphrase')).toHaveAttribute('autocomplete', 'new-password');
  await expect(field(page, 'Passphrase')).toHaveAttribute('type', 'password');
  await page.keyboard.press('Escape');
  await expect(setUp).toBeHidden();
  await expect(page.getByText('Not saved. The form is still here.')).toBeVisible();
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');

  await button(page, 'Save').click();
  await shot(page, '1-set-up');
  // Text at 200% still fits the width, and can be scrolled to the end.
  const large = await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  await button(page, 'Set passphrase and save').scrollIntoViewIfNeeded();
  await expect(button(page, 'Set passphrase and save')).toBeInViewport();
  expect(await setUp.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
  await shot(page, '1-set-up-large');
  await large.evaluate((style) => (style as HTMLStyleElement).remove());
  await field(page, 'Passphrase').fill('short');
  await page.keyboard.press('Enter');
  await expect(setUp.getByText('Use at least 10 characters: 5 more.')).toBeVisible();
  // What is typed next goes into the field, not nowhere.
  await page.waitForTimeout(100);
  await expect(field(page, 'Passphrase')).toBeFocused();
  await field(page, 'Passphrase').fill(PASSPHRASE);
  await field(page, 'Passphrase again').fill('something else');
  await button(page, 'Set passphrase and save').click();
  await expect(setUp.getByText('The two do not match.')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Show the passphrase' }).check();
  await expect(field(page, 'Passphrase')).not.toHaveAttribute('type', 'password');
  await field(page, 'Passphrase again').fill(PASSPHRASE);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Saved on this device. Maria Santos, 1 medicine.')).toBeVisible();

  // Each visit asks again; the form itself does not wait for that.
  await page.reload();
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await button(page, 'Saved patients').click();
  await expect(field(page, 'Passphrase')).toHaveAttribute('autocomplete', 'current-password');
  await field(page, 'Passphrase').fill('not the passphrase');
  await page.keyboard.press('Enter');
  await expect(page.getByText('That is not the passphrase. Nothing was changed.')).toBeVisible();
  await shot(page, '2-unlock');
  await page.keyboard.press('Escape');
  await expect(page.getByText('Saved patients are locked')).toBeVisible();
  await expect(page.getByText('Nothing saved yet')).toHaveCount(0);
  await button(page, 'Unlock').click();
  await unlock(page);
  await expect(page.getByRole('listitem').getByText('Maria Santos')).toBeVisible();
  await shot(page, '3-list');
});

test('a form kept earlier goes by itself only when all of it is saved', async ({ page }) => {
  await saveFirst(page);
  const lockAndUnlock = async () => {
    await button(page, 'Lock saved patients').click();
    await button(page, 'Saved patients').click();
    await unlock(page);
  };
  // A changed address was not saved, so the form comes back with it.
  await change(page);
  await lockAndUnlock();
  await button(page, 'Back to the form').click();
  await expect(field(page, 'Patient address')).toHaveValue('12 Example Street, corrected');
  // Typed back as it was saved, it is the same as the saved one.
  await field(page, 'Patient address').fill('12 Example Street');
  await lockAndUnlock();
  await expect(page.getByText('1 patient, last saved first')).toBeVisible();
  await expect(page.getByText(/not saved$/)).toHaveCount(0);
  await button(page, 'Back to the form').click();
  await expect(field(page, 'Patient name')).toHaveValue('');
});

test('forms not saved are discarded one, some or all at a time, without a question and with Undo', async ({ page }) => {
  await saveFirst(page);
  await countPrints(page);
  for (const [i, name] of ['Ana', 'Ben', 'Cara', 'Dan', 'Eva'].entries()) {
    await button(page, 'New prescription').click();
    await write(page, name, `Medicine ${i}`);
    await button(page, 'View page').click();
    await button(page, 'Print').click();
    await page.getByRole('button', { name: 'Print anyway' }).click();
    await expect.poll(() => prints(page)).toBe(i + 1);
    await button(page, 'Back to the form').click();
  }
  await button(page, 'New prescription').click();
  await button(page, 'Saved patients').click();
  await expect(page.getByText('5 forms not saved')).toBeVisible();
  await button(page, 'Show forms not saved').click();
  const row = (name: string) => page.getByRole('checkbox', { name: new RegExp(`^Select the form for ${name},`) });
  const names = ['Eva', 'Dan', 'Cara', 'Ben', 'Ana'];
  const left = async (...which: string[]) => {
    for (const name of names) await expect(row(name)).toHaveCount(which.includes(name) ? 1 : 0);
  };
  await left(...names);

  // One tap for one.
  await page.getByRole('button', { name: /^Discard the form for Dan,/ }).click();
  await expect(page.getByRole('dialog').or(page.getByRole('alertdialog'))).toHaveCount(0);
  await left('Eva', 'Cara', 'Ben', 'Ana');
  // A second one while Undo is still there adds to it.
  await page.getByRole('button', { name: /^Discard the form for Ben,/ }).click();
  await expect(page.getByText('2 forms discarded.')).toBeVisible();
  await left('Eva', 'Cara', 'Ana');
  await button(page, 'Undo').click();
  await expect(page.getByText('2 forms brought back.')).toBeVisible();
  await left(...names);

  // One drag along the boxes and one tap for several. A tap on the box or on the name changes one.
  const order = await page.getByRole('checkbox', { name: /^Select the form for/ }).evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')!.split(' ')[4]!.replace(',', '')));
  const [from, to] = [(await row(order[1]!).boundingBox())!, (await row(order[3]!).boundingBox())!];
  await page.mouse.move(from.x + 20, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText('3 of 5 selected')).toBeVisible();
  for (const [at, name] of order.entries()) await expect(row(name)).toBeChecked({ checked: at >= 1 && at <= 3 });
  await shot(page, 'select');
  await row(order[2]!).click();
  await expect(row(order[2]!)).not.toBeChecked();
  // The page can have scrolled.
  const box = (await row(order[1]!).boundingBox())!;
  await page.mouse.click(box.x + 20, box.y + box.height / 2);
  await expect(page.getByText('1 of 5 selected')).toBeVisible();
  await row(order[0]!).press('Space');
  await button(page, 'Discard 2 selected forms').click();
  await expect(page.getByText('2 forms discarded.')).toBeVisible();
  await left(order[1]!, order[2]!, order[4]!);

  // All but one, then all. Once the message is closed, the next one has an Undo of its own.
  await button(page, 'Close message').click();
  await page.getByRole('checkbox', { name: 'Select all forms not saved' }).click();
  await row(order[2]!).click();
  await button(page, 'Discard 2 selected forms').click();
  await left(...[]);
  await expect(page.getByText('1 form not saved')).toBeVisible();
  await button(page, 'Undo').click();
  await expect(page.getByText('3 forms not saved')).toBeVisible();
  await button(page, 'Discard all forms not saved').click();
  await expect(page.getByText(/not saved$/)).toHaveCount(0);
  await button(page, 'Undo').click();
  await page.getByRole('button', { name: new RegExp(`^Open the form for ${order[1]},`) }).click();
  await expect(field(page, 'Patient name')).toHaveValue(order[1]!);
});

test('a swipe to the left discards a form that was not saved, and a short one does not', async ({ page, browserName }) => {
  // Also on a wide screen with a mouse: some laptops have a touch screen too.
  test.skip(browserName !== 'chromium', 'Needs real touches');
  await saveFirst(page);
  await change(page);
  await button(page, 'Lock saved patients').click();
  await write(page, 'Pedro Reyes', 'Cetirizine');
  await button(page, 'Saved patients').click();
  await unlock(page);
  await button(page, 'Show forms not saved').click();
  const open = page.getByRole('button', { name: /^Open the form for Maria Santos/ });
  const touch = await page.context().newCDPSession(page);
  const swipe = async (by: number) => {
    const box = (await open.boundingBox())!;
    const [x, y] = [box.x - 10, box.y + box.height / 2];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let step = 1; step <= 8; step++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - (by * step) / 8, y }] });
    if (by > 150) await shot(page, 'swipe');
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipe(60);
  await expect(page.getByText('1 form not saved')).toBeVisible();
  await swipe(180);
  await expect(open).toHaveCount(0);
  await expect(page.getByText('1 form discarded.')).toBeVisible();
  await button(page, 'Undo').click();
  await expect(page.getByText('1 form not saved')).toBeVisible();
});

test('Lock leaves no readable patient anywhere, in any tab, and unlocking brings the form back', async ({ page, context }) => {
  await saveFirst(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const other = await context.newPage();
  await toForm(other);
  await expect(field(other, 'Patient name')).toHaveValue('Maria Santos');
  // The search itself works: before locking, the form is readable in localStorage and nowhere else.
  const before = await findStored(page, SECRETS);
  expect(before.found.length).toBeGreaterThan(0);
  expect(before.found.filter((place) => !place.startsWith('localStorage rx-expo-draft'))).toEqual([]);

  await field(page, 'Date').fill('2030-01-31');
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 2').fill('Zinc oxide');
  await button(page, 'Remove medicine 2').click();
  await button(page, 'Lock saved patients').click();
  await expect(page.getByText(/unfinished forms? (is|are) locked away/)).toBeVisible();
  for (const tab of [page, other]) {
    await expect(field(tab, 'Patient name')).toHaveValue('');
    await expect(tab.getByText('No medicines yet')).toBeVisible();
    await expect(tab.getByText(/PRC 0012345/).or(field(tab, 'PRC number'))).toBeVisible();
    await expect(tab.locator('body')).not.toContainText(/Maria|Zinc/);
  }
  const after = await findStored(page, SECRETS);
  expect(after.found).toEqual([]);
  expect(after.looked).toBeGreaterThan(20);
  await shot(page, '4-locked');

  // A new patient written meanwhile is not replaced.
  await write(page, 'Pedro Reyes', 'Cetirizine');
  // Nothing is said about the other one while this one is written. It is under Saved.
  await expect(page.getByText(/unfinished form/)).toHaveCount(0);
  await button(page, 'Saved patients').click();
  await unlock(page);
  await expect(page.getByText(/^\d forms? not saved$/)).toBeVisible();
  await button(page, 'Show forms not saved').click();
  await shot(page, '5-waiting');
  await page.getByRole('button', { name: /^Open the form for Maria Santos/ }).last().click();
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await expect(field(page, 'Generic name 1').or(page.getByText('Zinc oxide').first())).toBeVisible();
  await button(page, 'Saved patients').click();
  await button(page, 'Show forms not saved').click();
  await page.getByRole('button', { name: /^Discard the form for Pedro Reyes/ }).click();
  await expect(page.getByText('Pedro Reyes')).toHaveCount(0);
  await button(page, 'Back to the form').click();

  // With an empty form it comes straight back, on the date that was picked.
  await field(page, 'Date').fill('2030-01-31');
  await button(page, 'Lock saved patients').click();
  await expect(field(page, 'Patient name')).toHaveValue('');
  await button(page, 'Unlock').click();
  await unlock(page);
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await expect(field(page, 'Date')).toHaveValue('2030-01-31');
});

const MINUTE = 60_000;

test('a form that was saved or printed is over: no reminder, and only what has no copy is kept', async ({ page }) => {
  await page.clock.install();
  await saveFirst(page);
  const reminder = page.getByText(/unfinished form/);
  await page.clock.runFor(16 * MINUTE);
  await expect(field(page, 'Patient name')).toHaveValue('');
  await expect(reminder).toHaveCount(0);

  // Printed only. "New" asks nothing, and the form is kept without a word.
  await page.keyboard.press('Shift');
  await write(page, 'Pedro Reyes', 'Cetirizine');
  await countPrints(page);
  await button(page, 'View page').click();
  await button(page, 'Print').click();
  const anyway = page.getByRole('button', { name: 'Print anyway' });
  await anyway.click();
  await expect.poll(() => prints(page)).toBe(1);
  await button(page, 'Back to the form').click();
  await button(page, 'New prescription').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(field(page, 'Patient name')).toHaveValue('');
  await expect(reminder).toHaveCount(0);

  // Interrupted work is brought up, for a day.
  await write(page, 'Jose Rizal', 'Losartan');
  await page.clock.runFor(16 * MINUTE);
  await expect(reminder).toBeVisible();
  await shot(page, 'reminder');
  await page.keyboard.press('Shift');
  await field(page, 'Patient name').fill('Next');
  await expect(reminder).toHaveCount(0);
  await field(page, 'Patient name').fill('');
  await expect(reminder).toBeVisible();
  await page.getByRole('button', { name: /^Not now/ }).click();
  await expect(reminder).toHaveCount(0);

  await button(page, 'Saved patients').click();
  await unlock(page);
  await expect(page.getByText('2 forms not saved')).toBeVisible();
  await button(page, 'Show forms not saved').click();
  await expect(page.getByRole('button', { name: /^Open the form for / })).toHaveCount(2);
  await button(page, 'Discard all forms not saved').click();
  await expect(page.getByText(/not saved$/)).toHaveCount(0);
  await expect(page.getByText('1 patient, last saved first')).toBeVisible();
});

/** Files under `folder` that hold any of `texts`, in either of the encodings browsers use. */
function findOnDisk(folder: string, texts: string[]): string[] {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  return files.flatMap(({ parentPath, name }) => {
    const path = join(parentPath, name);
    const bytes = readFileSync(path);
    return texts.filter((text) => bytes.includes(text) || bytes.includes(Buffer.from(text, 'utf16le'))).map((text) => `${path.slice(folder.length + 1)}: ${text}`);
  });
}

test('the browser’s own files hold no saved patient', async ({ playwright, browserName, baseURL }, info) => {
  test.skip(!info.project.name.endsWith('desktop'), 'The files are the same on phones.');
  // The name of the test has a curly quote, which WebKit on Linux cannot take in a path.
  const folder = mkdtempSync(join(tmpdir(), 'rx-profile-'));
  const context = await playwright[browserName].launchPersistentContext(folder, { baseURL: baseURL! });
  const page = await context.newPage();
  await saveFirst(page);
  await page.evaluate(async () => {
    for (let n = 1; n <= 50; n++) await window.__rxBench!.savePatient(n);
    // Shows that this search would find a patient stored as plain text.
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('control');
      request.onupgradeneeded = () => request.result.createObjectStore('plain').put({ name: 'Readable Control' }, 1);
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
  });
  await field(page, 'Patient address').fill('12 Example Street, changed');
  await button(page, 'Lock saved patients').click();
  await expect(page.getByText('An unfinished form is locked away.')).toBeVisible();
  await context.close();
  expect(findOnDisk(folder, ['Readable Control']).length).toBeGreaterThan(0);
  const found = findOnDisk(folder, [...SECRETS, 'Synthetic Patient 17', '17 Example Street', 'synthetic-17', 'synthetic-rx-17']);
  // The unfinished form was in localStorage, and browsers clear old versions of that later. See README.
  expect(found.filter((place) => !/(^|\/)Local ?Storage\//.test(place))).toEqual([]);
});

test('locks after 15 minutes without use, in the open and in a closed app', async ({ page, context }) => {
  await page.clock.install();
  await saveFirst(page);
  // In use, though the form is not changed.
  for (let i = 0; i < 4; i++) {
    await page.clock.runFor(6 * MINUTE);
    await page.keyboard.press('Shift');
  }
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await expect(button(page, 'Lock saved patients')).toBeVisible();
  await page.clock.runFor(16 * MINUTE);
  await expect(field(page, 'Patient name')).toHaveValue('');
  await expect(button(page, 'Lock saved patients')).toHaveCount(0);
  expect((await findStored(page, SECRETS)).found).toEqual([]);

  // Locked, and still a form is written, left and put away.
  await page.keyboard.press('Shift');
  await write(page, 'Maria Santos');
  await page.clock.runFor(16 * MINUTE);
  await expect(field(page, 'Patient name')).toHaveValue('');
  expect((await findStored(page, SECRETS)).found).toEqual([]);

  // Closed with a patient on screen, opened again after a while.
  await page.keyboard.press('Shift');
  await write(page, 'Maria Santos', 'Cetirizine');
  await page.close();
  const again = await context.newPage();
  await again.clock.install({ time: Date.now() + 120 * MINUTE });
  await toForm(again);
  await expect(again.getByText('An unfinished form is locked away.')).toBeVisible();
  await expect(field(again, 'Patient name')).toHaveValue('');
  expect((await findStored(again, SECRETS)).found).toEqual([]);
  await button(again, 'Unlock').click();
  await unlock(again);
  await expect(field(again, 'Patient name')).toHaveValue('Maria Santos');
});

test('without a passphrase, an old form loses its patient only when nobody is using the app', async ({ page }) => {
  await page.clock.install();
  await toForm(page);
  await button(page, 'Add your details').click();
  await field(page, 'Prescriber name').fill('Juan Dela Cruz, MD');
  await write(page, 'Maria Santos');
  await page.clock.runFor(11 * 60 * MINUTE);
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await page.keyboard.press('Shift');
  // Used all the time, 13 hours after the last change.
  for (let i = 0; i < 12; i++) {
    await page.clock.runFor(10 * MINUTE);
    await page.keyboard.press('Shift');
  }
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await page.clock.runFor(16 * MINUTE);
  await expect(field(page, 'Patient name')).toHaveValue('');
  await expect(page.getByText('No medicines yet')).toBeVisible();
  const notice = page.getByText(/were cleared after 12 hours/);
  await expect(notice).toBeVisible();
  // Nobody was there to read it, so it is still there an hour later.
  await page.clock.runFor(60 * MINUTE);
  await expect(notice).toBeVisible();
  await shot(page, 'cleared');
  await button(page, 'OK').click();
  await expect(notice).toHaveCount(0);
  await expect(field(page, 'Prescriber name')).toHaveValue('Juan Dela Cruz, MD');
  expect((await findStored(page, SECRETS)).found).toEqual([]);
});

test('the passphrase can be changed, and a forgotten one means starting again', async ({ page }) => {
  await saveFirst(page);
  await button(page, 'Saved patients').click();
  await fromMenu(page, 'Unlocking');
  await field(page, 'Present passphrase').fill('not the passphrase');
  await field(page, 'New passphrase').fill('quite another one');
  await field(page, 'New passphrase again').fill('quite another one');
  await button(page, 'Change passphrase').click();
  await expect(page.getByText('That is not the passphrase. Nothing was changed.')).toBeVisible();
  await shot(page, '6-change');
  await field(page, 'Present passphrase').fill(PASSPHRASE);
  await button(page, 'Change passphrase').click();
  await expect(page.getByText('The passphrase was changed.')).toBeVisible();
  await button(page, 'Lock saved patients').click();
  await button(page, 'Unlock').click();
  await field(page, 'Passphrase').fill(PASSPHRASE);
  await page.keyboard.press('Enter');
  await expect(page.getByText('That is not the passphrase. Nothing was changed.')).toBeVisible();
  await unlock(page, 'quite another one');
  await expect(page.getByRole('listitem').getByText('Maria Santos')).toBeVisible();

  await page.reload();
  await expect(sheet(page, 'Unlock saved patients')).toBeVisible();
  await page.keyboard.press('Escape');
  await toForm(page);
  await button(page, 'New prescription').click();
  await write(page, 'Pedro Reyes');
  await button(page, 'Save').click();
  await button(page, 'Forgot the passphrase?').click();
  const question = page.getByRole('alertdialog', { name: 'Reset and start again?' });
  await expect(question.getByText(/cannot be undone/)).toBeVisible();
  await shot(page, '7-erase');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await button(page, 'Forgot the passphrase?').click();
  await question.getByRole('button', { name: 'Erase and reset' }).click();
  await setPassphrase(page);
  await expect(page.getByText('Saved on this device. Pedro Reyes, 1 medicine.')).toBeVisible();
  await button(page, 'Saved patients').click();
  await expect(page.getByText('1 patient, last saved first')).toBeVisible();
  await expect(page.getByRole('listitem').getByText('Pedro Reyes')).toBeVisible();
});

/** Local time on a day of December 2026. */
const december = (day: number, hour = 9) => new Date(2026, 11, day, hour);
/** The app is put aside and picked up again: timers that were due fire once, as when a computer wakes up. */
const wait = (page: Page, hours: number) => page.clock.fastForward(hours * 60 * MINUTE);
const sheetText = (page: Page) => page.getByRole('main').locator('svg.rx-page').first();
const countPrints = (page: Page) => page.evaluate(() => (window.print = () => void ((window as { printed?: number }).printed = ((window as { printed?: number }).printed ?? 0) + 1)));
const prints = (page: Page) => page.evaluate(() => (window as { printed?: number }).printed ?? 0);

test('saving on a later day leaves the record of the first day as it was', async ({ page }) => {
  await page.clock.install({ time: december(1) });
  await saveFirst(page);
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 2').fill('Cetirizine');
  // A correction on the same day stays one record.
  await button(page, 'Save').click();
  await expect(page.getByText('Saved on this device. Maria Santos, 2 medicines.')).toBeVisible();
  await change(page);

  await wait(page, 24);
  await expect(field(page, 'Patient name')).toHaveValue('');
  await button(page, 'Unlock').click();
  await unlock(page);
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await expect(field(page, 'Date')).toHaveValue('2026-12-02');
  await expect(page.getByText(/was locked away earlier/)).toHaveCount(0);
  await button(page, 'Remove medicine 2').click();
  for (let i = 0; i < 2; i++) {
    await button(page, 'Save').click();
    await expect(page.getByText('Saved on this device. Maria Santos, 1 medicine.')).toBeVisible();
  }

  await button(page, 'Saved patients').click();
  await button(page, 'Earlier (1) prescriptions of Maria Santos').click();
  await expect(button(page, 'Open Maria Santos, 2026-12-02')).toBeVisible();
  await expect(button(page, 'Repeat Maria Santos, 2026-12-01')).toBeVisible();
  await expect(page.getByText('Zinc oxide')).toHaveCount(2);
  await expect(page.getByText('Cetirizine')).toHaveCount(1);
});

test('a record saved the day before under today’s date is not replaced either', async ({ page }) => {
  await page.clock.install({ time: december(1) });
  await toForm(page);
  await write(page, 'Maria Santos');
  await field(page, 'Date').fill('2026-12-02');
  await button(page, 'Save').click();
  await setPassphrase(page);
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();
  await button(page, 'Lock saved patients').click();
  await wait(page, 24);
  await button(page, 'Saved patients').click();
  await unlock(page);
  await button(page, 'Open Maria Santos, 2026-12-02').click();
  await button(page, 'Edit name and strength of medicine 1').click();
  await field(page, 'Generic name 1').fill('Cetirizine');
  for (let i = 0; i < 2; i++) {
    await button(page, 'Save').click();
    await expect(page.getByText(/^Saved on this device/)).toBeVisible();
    await page.getByRole('button', { name: 'Close message' }).click();
  }
  await button(page, 'Saved patients').click();
  await button(page, 'Earlier (1) prescriptions of Maria Santos').click();
  await expect(page.getByText('Zinc oxide')).toHaveCount(1);
  await expect(page.getByText('Cetirizine')).toHaveCount(1);
});

test('a form closed in the evening is dated afresh the next day, unless its date was picked', async ({ page, context }) => {
  await page.clock.install({ time: december(1, 20) });
  await saveFirst(page);
  await change(page);
  await page.close();
  const next = await context.newPage();
  await next.clock.install({ time: december(2) });
  await toForm(next);
  await button(next, 'Unlock').click();
  await unlock(next);
  await expect(field(next, 'Patient name')).toHaveValue('Maria Santos');
  await expect(field(next, 'Date')).toHaveValue('2026-12-02');
  await button(next, 'View page').click();
  await expect(sheetText(next).getByText('12/02/2026')).toBeVisible();
  await next.goBack();

  await expect(next.getByText('Date you chose')).toHaveCount(0);
  await field(next, 'Date').fill('2026-12-10');
  await next.close();
  const later = await context.newPage();
  await later.clock.install({ time: december(3) });
  await toForm(later);
  await button(later, 'Unlock').click();
  await unlock(later);
  await expect(field(later, 'Date')).toHaveValue('2026-12-10');
  await expect(later.getByText('Date you chose')).toBeVisible();
  await shot(later, '13-date');
});

test('two tabs asleep over midnight bring one form back, not two', async ({ page, context }) => {
  await context.clock.install({ time: december(1) });
  await saveFirst(page);
  await change(page);
  const other = await context.newPage();
  await toForm(other);
  await expect(field(other, 'Patient name')).toHaveValue('Maria Santos');
  await context.clock.fastForward(24 * 60 * MINUTE);
  for (const tab of [page, other]) await expect(field(tab, 'Patient name')).toHaveValue('');
  await button(page, 'Unlock').click();
  await unlock(page);
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await expect(field(page, 'Date')).toHaveValue('2026-12-02');
  await expect(page.getByText(/locked away/).filter({ hasNotText: 'After 15 minutes' })).toHaveCount(0);
});

test('two tabs open at midnight save one prescription of the new day, not two', async ({ page, context }) => {
  await context.clock.install({ time: december(1, 23) });
  await context.clock.fastForward(50 * MINUTE);
  await saveFirst(page);
  const other = await context.newPage();
  await toForm(other);
  await expect(field(other, 'Patient name')).toHaveValue('Maria Santos');
  await context.clock.fastForward(12 * MINUTE);
  // A form left in view moves on when it is saved.
  await button(page, 'Save').click();
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();
  await button(other, 'Save').click();
  await unlock(other);
  await expect(other.getByText(/^Saved on this device/)).toBeVisible();
  await button(other, 'Saved patients').click();
  await button(other, 'Earlier (1) prescriptions of Maria Santos').click();
  await expect(button(other, 'Open Maria Santos, 2026-12-02')).toHaveCount(1);
  await expect(button(other, 'Repeat Maria Santos, 2026-12-01')).toHaveCount(1);
});

test('a tab that wakes up after the other leaves nothing to settle there', async ({ page, context }) => {
  await context.clock.install({ time: december(1) });
  await saveFirst(page);
  await change(page);
  const other = await context.newPage();
  // This one notices the new day a second later.
  await other.addInitScript(() => {
    const every = window.setInterval.bind(window);
    window.setInterval = ((act: () => void, time?: number) => every(() => setTimeout(act, 1000), time)) as typeof window.setInterval;
    const listen = BroadcastChannel.prototype.addEventListener;
    BroadcastChannel.prototype.addEventListener = function (this: BroadcastChannel, type: string, act: (event: MessageEvent) => void) {
      listen.call(this, type, (event) => setTimeout(() => act(event as MessageEvent), 1000));
    } as typeof listen;
  });
  await toForm(other);
  await expect(field(other, 'Patient name')).toHaveValue('Maria Santos');
  await context.clock.fastForward(24 * 60 * MINUTE);
  for (const tab of [page, other]) await expect(field(tab, 'Patient name')).toHaveValue('');
  await button(page, 'Unlock').click();
  await unlock(page);
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await expect(field(page, 'Date')).toHaveValue('2026-12-02');
  await expect(page.getByText(/locked away/).filter({ hasNotText: 'After 15 minutes' })).toHaveCount(0);
});

test('without a passphrase, a page left open overnight prints the new date', async ({ page }) => {
  await page.clock.install({ time: december(1, 22) });
  await toForm(page);
  await write(page, 'Maria Santos');
  await button(page, 'View page').click();
  await expect(sheetText(page).getByText('12/01/2026')).toBeVisible();
  await wait(page, 10);
  await expect(sheetText(page).getByText('12/02/2026')).toBeVisible();
});

test('a form kept by the version before this one is read, and dated today', async ({ page }) => {
  await page.clock.install({ time: december(2) });
  const item = { key: 'm', reg: '', generic: 'Zinc oxide', brand: '', strength: '', form: '', quantity: '', sig: '' };
  await page.addInitScript(([draft]) => {
    if (!localStorage.getItem('rx-expo-draft')) localStorage.setItem('rx-expo-draft', draft!);
  }, [JSON.stringify({ rx: { id: 'a', patientId: 'b', patientName: 'Maria Santos', date: '2026-12-01', items: [item] }, changed: +december(1, 23) })]);
  await toForm(page);
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await expect(field(page, 'Date')).toHaveValue('2026-12-02');
  await expect(page.getByText('Zinc oxide').first()).toBeVisible();
  await button(page, 'Save').click();
  await setPassphrase(page);
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();
});

test('a repeated prescription has the prescriber’s details of now, and says where its notes are from', async ({ page }) => {
  await page.clock.install({ time: december(1) });
  await toForm(page);
  await button(page, 'Add your details').click();
  await field(page, 'Clinic name').fill('Old Example Clinic');
  await field(page, 'PTR number').fill('0000001');
  await field(page, 'Additional notes').fill('Return in a week.');
  await saveFirst(page);
  await wait(page, 24);
  await field(page, 'Clinic name').fill('New Example Clinic');
  await field(page, 'PTR number').fill('0000002');
  await button(page, 'Saved patients').click();
  await unlock(page);
  // What was locked away came back first, and is about to be replaced.
  await button(page, 'Repeat Maria Santos, 2026-12-01').click();
  await expect(field(page, 'Patient address')).toHaveValue('12 Example Street');
  await expect(field(page, 'Additional notes')).toHaveValue('Return in a week.');
  const line = page.getByText('Notes copied from 1 Dec 2026');
  await expect(line).toBeVisible();
  await shot(page, '14-notes');
  await button(page, 'Show the copied notes').click();
  await expect(field(page, 'Additional notes')).toBeFocused();
  await page.reload();
  await expect(line).toBeVisible();

  await button(page, 'View page').click();
  await expect(sheetText(page).getByText('New Example Clinic')).toBeVisible();
  await expect(sheetText(page).getByText('PTR: 0000002')).toBeVisible();
  await expect(sheetText(page).getByText('Zinc oxide')).toBeVisible();
  await page.goBack();
  await button(page, 'Clear notes').click();
  await expect(field(page, 'Additional notes')).toHaveValue('');
  await expect(line).toHaveCount(0);
});

test('opening the prescriber’s details never takes the cursor out of a field that is being typed in', async ({ page }) => {
  // A busy device: everything that waits for its turn comes late.
  await page.addInitScript(() => {
    const later = window.setTimeout;
    window.setTimeout = ((work: () => void, ms = 0, ...rest: []) => later(work, ms || 400, ...rest)) as typeof setTimeout;
  });
  await toForm(page);
  await button(page, 'Add your details').click();
  await expect(field(page, 'Prescriber name')).toBeFocused({ timeout: 300 });
  await field(page, 'Additional notes').focus();
  await page.waitForTimeout(600);
  await expect(field(page, 'Additional notes')).toBeFocused();
});

for (const [route, title] of [['page', 'The prescription is locked away'], ['lab-page', 'The lab request is locked away']] as const) {
  test(`a locked page cannot be printed, and is unlocked in place: ${route}`, async ({ page }) => {
    await page.clock.install({ time: december(1) });
    await saveFirst(page);
    await change(page);
    await page.goto(`/#${route}`);
    await expect(sheetText(page).getByText('Maria Santos')).toBeVisible();
    await countPrints(page);
    // The question about what is missing is open when the app locks.
    await button(page, 'Print').click();
    await expect(button(page, 'Print anyway')).toBeVisible();
    await page.clock.runFor(16 * MINUTE);

    await expect(page.getByText(title)).toBeVisible();
    await expect(button(page, 'Print anyway')).toHaveCount(0);
    await expect(page.locator('svg.rx-page')).toHaveCount(0);
    for (const name of ['Print', 'Save picture']) {
      await expect(button(page, name)).toBeDisabled();
      await button(page, name).click({ force: true });
    }
    await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
    await expect(page.locator('#rx-print')).toHaveCount(0);
    expect(await prints(page)).toBe(0);
    await shot(page, `15-locked-${route}`);

    await button(page, 'Unlock').click();
    await unlock(page);
    await expect(sheetText(page).getByText('Maria Santos')).toBeVisible();
    await button(page, 'Print').click();
    await button(page, 'Print anyway').click();
    await expect.poll(() => prints(page)).toBe(1);
  });
}

test('a finished form is not on the page any more once the app locks, and no empty page can be printed', async ({ page }) => {
  await page.clock.install({ time: december(1) });
  await saveFirst(page);
  await page.goto('/#page');
  await expect(sheetText(page).getByText('Maria Santos')).toBeVisible();
  await page.clock.runFor(16 * MINUTE);
  await expect(page.getByText('Nothing on this form')).toBeVisible();
  await expect(page.locator('svg.rx-page')).toHaveCount(0);
  await expect(button(page, 'Print')).toBeDisabled();
});

test('the Print command on a locked form does not print an empty prescription', async ({ page }) => {
  await saveFirst(page);
  // Ready once the page would be printed.
  await expect.poll(async () => {
    await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
    return page.locator('#rx-print').count();
  }).toBe(1);
  await button(page, 'Lock saved patients').click();
  await expect(field(page, 'Patient name')).toHaveValue('');
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  await expect(page.locator('#rx-print')).toHaveCount(0);
});

const SENSOR = 'Use Face ID, Touch ID or fingerprint';
const NEXT = 'quite another one';

/** A device with a fingerprint reader. Only Chromium can pretend to have one. */
async function withSensor(page: Page, context: BrowserContext) {
  const device = await context.newCDPSession(page);
  await device.send('WebAuthn.enable');
  const { authenticatorId } = await device.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, hasPrf: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  return (works: boolean) => device.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: works });
}

test('Face ID or a fingerprint is not offered where the browser cannot do that', async ({ page, browserName }) => {
  test.skip(browserName === 'chromium');
  await toForm(page);
  await write(page, 'Maria Santos');
  await button(page, 'Save').click();
  await expect(field(page, 'Passphrase')).toBeFocused();
  await expect(button(page, SENSOR)).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: /^Also unlock with Face ID/ })).toHaveCount(0);
});

test('Face ID or a fingerprint is enough, and a passphrase can be added and reset with it', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium');
  const sensor = await withSensor(page, context);
  await toForm(page);
  await write(page, 'Maria Santos');
  await button(page, 'Save').click();
  await shot(page, '8-sensor-first');
  await button(page, SENSOR).click();
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();

  // Nothing was typed, and nothing needs to be.
  await page.reload();
  await button(page, 'Saved patients').click();
  await expect(button(page, 'Use a passphrase instead')).toHaveCount(0);
  await button(page, SENSOR).click();
  await expect(page.getByRole('listitem').getByText('Maria Santos')).toBeVisible();

  // The only way in cannot be removed. A passphrase can be added as a backup.
  await fromMenu(page, 'Unlocking');
  await page.getByRole('radio', { name: 'Face ID or fingerprint' }).check();
  await expect(button(page, 'Stop using it')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Passphrase', exact: true }).check();
  await expect(field(page, 'Present passphrase')).toHaveCount(0);
  await field(page, 'New passphrase').fill(PASSPHRASE);
  await field(page, 'New passphrase again').fill(PASSPHRASE);
  await button(page, 'Add a passphrase').click();
  await expect(page.getByText('The passphrase is set. Either one unlocks now.')).toBeVisible();

  // Forgotten: the sensor vouches for the doctor and the patients stay.
  await button(page, 'Lock saved patients').click();
  await button(page, 'Unlock').click();
  await button(page, 'Use a passphrase instead').click();
  await button(page, 'Forgot the passphrase?').click();
  await shot(page, '9-reset');
  await field(page, 'New passphrase').fill(NEXT);
  await field(page, 'New passphrase again').fill(NEXT);
  await button(page, 'Confirm and set').click();
  await expect(page.getByRole('listitem').getByText('Maria Santos')).toBeVisible();
  await button(page, 'Lock saved patients').click();
  await button(page, 'Unlock').click();
  await button(page, 'Use a passphrase instead').click();
  await field(page, 'Passphrase').fill(PASSPHRASE);
  await page.keyboard.press('Enter');
  await expect(page.getByText('That is not the passphrase. Nothing was changed.')).toBeVisible();
  await unlock(page, NEXT);
  await expect(page.getByRole('listitem').getByText('Maria Santos')).toBeVisible();

  // Refused by the person or the device: the passphrase works.
  await button(page, 'Lock saved patients').click();
  await sensor(false);
  await button(page, 'Unlock').click();
  await button(page, SENSOR).click();
  await expect(page.getByText(/did not answer/)).toBeVisible();
  await button(page, 'Use a passphrase instead').click();
  await unlock(page, NEXT);
  await expect(page.getByRole('listitem').getByText('Maria Santos')).toBeVisible();
});

test('Face ID or a fingerprint can be added later, and taken away again', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium');
  await withSensor(page, context);
  await toForm(page);
  await write(page, 'Maria Santos');
  await button(page, 'Save').click();
  await button(page, 'Use a passphrase instead').click();
  await setPassphrase(page);
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();
  await button(page, 'Saved patients').click();
  await fromMenu(page, 'Unlocking');
  await page.getByRole('radio', { name: 'Face ID or fingerprint' }).check();
  await field(page, 'Present passphrase').fill(PASSPHRASE);
  await button(page, 'Set up').click();
  await expect(page.getByText('You can now unlock with Face ID, Touch ID or fingerprint.')).toBeVisible();
  await button(page, 'Lock saved patients').click();
  await button(page, 'Unlock').click();
  await button(page, SENSOR).click();
  await expect(page.getByRole('listitem').getByText('Maria Santos')).toBeVisible();
  await fromMenu(page, 'Unlocking');
  await page.getByRole('radio', { name: 'Face ID or fingerprint' }).check();
  await button(page, 'Stop using it').click();
  await expect(page.getByText('Only the passphrase unlocks now.')).toBeVisible();
  await button(page, 'Lock saved patients').click();
  await button(page, 'Unlock').click();
  await expect(field(page, 'Passphrase')).toBeVisible();
  await expect(button(page, SENSOR)).toHaveCount(0);
});

test('search, and delete one prescription, one patient or everything', async ({ page }) => {
  await saveFirst(page, 'Maria Santos-Patiño');
  await button(page, 'Saved patients').click();
  await button(page, 'New prescription for Maria Santos-Patiño').click();
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill('Cetirizine');
  await button(page, 'Save').click();
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();
  await page.evaluate(async () => {
    for (let n = 1; n <= 3; n++) await window.__rxBench!.savePatient(n);
  });
  await button(page, 'Saved patients').click();
  await expect(page.getByText('4 patients, last saved first')).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Search saved patients' });
  await search.fill('patino mar');
  await expect(page.getByText('1 of 4 patients')).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await search.fill('nobody');
  await expect(page.getByText('No saved patient with that name')).toBeVisible();
  await search.fill('patino');

  const question = page.getByRole('alertdialog');
  await page.getByRole('button', { name: /^Delete prescription of .* for Maria/ }).click();
  await expect(question.getByText(/cannot be undone/)).toBeVisible();
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('Cetirizine')).toBeVisible();
  await page.getByRole('button', { name: /^Delete prescription of .* for Maria/ }).click();
  await question.getByRole('button', { name: 'Delete prescription' }).click();
  await expect(page.getByText('Cetirizine')).toHaveCount(0);
  await expect(page.getByRole('listitem').getByText('Zinc oxide')).toBeVisible();

  await button(page, 'Delete patient Maria Santos-Patiño').click();
  await expect(question.getByText('This deletes the patient and the saved prescription. It cannot be undone.')).toBeVisible();
  await question.getByRole('button', { name: 'Delete patient' }).click();
  await expect(page.getByText('Maria Santos-Patiño was deleted.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search saved patients' }).click();
  await expect(page.getByText('3 patients, last saved first')).toBeVisible();

  await fromMenu(page, 'Delete all saved patients');
  await question.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
  await page.reload();
  await unlock(page);
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
});

test('several saved patients are deleted at once, with one question that names them', async ({ page }) => {
  await saveFirst(page);
  await page.evaluate(async () => {
    for (let n = 1; n <= 7; n++) await window.__rxBench!.savePatient(n);
  });
  await button(page, 'Saved patients').click();
  await expect(page.getByText('8 patients, last saved first')).toBeVisible();
  await button(page, 'Select patients to delete').click();
  // Nothing else is on the screen meanwhile.
  await expect(button(page, 'More about saved patients')).toHaveCount(0);
  await expect(button(page, 'New prescription for Maria Santos')).toHaveCount(0);
  const rows = page.getByRole('listitem').getByRole('checkbox');
  await expect(rows).toHaveCount(8);
  await expect(button(page, 'Delete')).toBeDisabled();
  const names = await rows.evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')!.replace('Select ', '')));
  expect(names.at(-1)).toBe('Maria Santos');

  // One drag over three of them.
  await rows.nth(3).scrollIntoViewIfNeeded();
  const [from, to] = [(await rows.nth(1).boundingBox())!, (await rows.nth(3).boundingBox())!];
  await page.mouse.move(from.x + 10, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 10, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText('3 of 8 selected')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Select all saved patients' })).toBeChecked({ indeterminate: true });
  await shot(page, 'select-saved');

  // One more that a search finds. The others stay selected.
  const search = page.getByRole('searchbox', { name: 'Search saved patients' });
  await search.fill('maria santos');
  await page.getByRole('checkbox', { name: 'Select Maria Santos', exact: true }).click();
  await expect(page.getByText('4 of 8 selected')).toBeVisible();
  await button(page, 'Delete 4 patients').click();
  const question = page.getByRole('alertdialog', { name: 'Delete 4 patients?' });
  for (const name of [...names.slice(1, 4), 'Maria Santos']) await expect(question).toContainText(name);
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('4 of 8 selected')).toBeVisible();
  await button(page, 'Delete 4 patients').click();
  await question.getByRole('button', { name: 'Delete patients' }).click();
  await expect(page.getByText('4 patients were deleted.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search saved patients' }).click();
  await expect(page.getByText('4 patients, last saved first')).toBeVisible();

  // All but one, and leaving without deleting.
  await button(page, 'Select patients to delete').click();
  await expect(page.getByText('0 of 4 selected')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Select all saved patients' }).click();
  await rows.first().click();
  await expect(button(page, 'Delete 3 patients')).toBeVisible();
  await button(page, 'Cancel selecting').click();
  await expect(page.getByText('4 patients, last saved first')).toBeVisible();

  // What was not chosen is still there, also after a reload.
  await page.reload();
  await unlock(page);
  await expect(page.getByText('4 patients, last saved first')).toBeVisible();
  await button(page, 'Select patients to delete').click();
  expect(await rows.evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')!.replace('Select ', '')))).toEqual([names[0], ...names.slice(4, 7)]);
});

test('selecting: hold a name, Shift for a range, a drag past the edge, and Back or Escape to leave', async ({ page }) => {
  await saveFirst(page);
  await page.evaluate(async () => {
    for (let n = 1; n <= 40; n++) await window.__rxBench!.savePatient(n);
  });
  await button(page, 'Saved patients').click();
  await expect(page.getByText('41 patients, last saved first')).toBeVisible();
  const count = page.getByText(/^\d+ of 41 selected$/);
  const row = (n: number) => page.getByRole('checkbox', { name: `Select Synthetic Patient ${n}`, exact: true });

  // Held on a touch screen, or by its box with a mouse, a patient further down is selected and stays in view.
  const mouse = await page.evaluate(() => matchMedia('(pointer: fine)').matches);
  const name = page.getByText('Synthetic Patient 36', { exact: true });
  await name.scrollIntoViewIfNeeded();
  if (mouse) await row(36).click();
  else await name.click({ delay: 800 });
  await expect(row(36)).toBeChecked();
  await expect(row(36)).toBeInViewport();
  await expect(count).toHaveText('1 of 41 selected');
  await page.keyboard.press('Escape');
  await expect(page.getByText('41 patients, last saved first')).toBeVisible();

  await button(page, 'Select patients to delete').click();
  await expect(count).toHaveText('0 of 41 selected');
  // By place: those saved in the same moment have no order of their own.
  const rows = page.getByRole('listitem').getByRole('checkbox');
  await rows.nth(1).click();
  await rows.nth(4).click({ modifiers: ['Shift'] });
  await expect(count).toHaveText('4 of 41 selected');
  // Escape in the question only closes that.
  await button(page, 'Delete 4 patients').click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(count).toHaveText('4 of 41 selected');
  await button(page, 'Back to saved patients').click();
  await expect(page.getByRole('heading', { name: 'Saved patients' })).toBeVisible();

  // Held near the bottom, the list goes on by itself.
  await button(page, 'Select patients to delete').click();
  const box = (await rows.nth(1).boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + box.height / 4);
  await page.mouse.down();
  // Within its own line nothing else is picked, wherever the drag began.
  await page.mouse.move(box.x + 10, box.y + box.height - 1, { steps: 2 });
  await page.waitForTimeout(50);
  await expect(count).toHaveText('1 of 41 selected');
  await page.mouse.move(box.x + 10, page.viewportSize()!.height - 104, { steps: 6 });
  // Two moves in one millisecond count as one, and a hand is never quite still.
  await page.waitForTimeout(50);
  await page.mouse.move(box.x + 10, page.viewportSize()!.height - 100);
  await expect(count).toHaveText(/^(2\d|3\d|4\d) of 41/);
  // No text is selected on the way.
  expect(await page.evaluate(() => String(getSelection()))).toBe('');
  await page.mouse.up();
  await page.waitForTimeout(100);
  const now = await count.textContent();
  await page.waitForTimeout(300);
  await expect(count).toHaveText(now!);
});

test('the first patient is near the top, also between the bars of a phone browser', async ({ page }) => {
  await saveFirst(page);
  await change(page);
  await button(page, 'Lock saved patients').click();
  await write(page, 'Pedro Reyes', 'Cetirizine');
  await button(page, 'Saved patients').click();
  await unlock(page);
  await page.evaluate(() => window.__rxBench!.savePatient(1));
  await page.reload();
  await unlock(page);
  await expect(page.getByText('2 patients, last saved first')).toBeVisible();
  const phone = page.viewportSize()!.width < 600;
  for (const [width, height] of phone ? [[390, 664], [360, 560], [320, 480]] : [[1280, 640], [980, 700]]) {
    await page.setViewportSize({ width: width!, height: height! });
    // With everything there is to say: no backup yet, and a form that was not saved.
    await expect(page.getByText('No backup yet')).toBeVisible();
    await expect(page.getByText('1 form not saved')).toBeVisible();
    const first = (await page.getByRole('listitem').first().boundingBox())!;
    expect(first.y).toBeLessThan(330);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await shot(page, `compact-${width}`);
  }
});

/** A real picture: a black line on a transparent ground. */
const drawSignature = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 100;
    const pen = canvas.getContext('2d')!;
    pen.lineWidth = 6;
    pen.moveTo(20, 80);
    pen.lineTo(150, 20);
    pen.lineTo(280, 80);
    pen.stroke();
    return canvas.toDataURL('image/png');
  });

test('the draft and signature of the earlier app arrive once and stay where they were', async ({ page }) => {
  await page.goto('/manifest.json');
  const png = await drawSignature(page);
  const draft = JSON.stringify({
    meta: { clinic: 'Sample Clinic', docName: 'Juan Dela Cruz, MD', prc: '0012345', ptName: 'Maria Santos', ptAge: '34', ptSex: 'Female', rxDate: '2025-01-05', rxNotes: 'Rest.' },
    items: [{ genericName: 'Amoxicillin', brandName: 'Samplemox', strength: '500 mg', form: 'Capsule', qty: '21', sig: '1 capsule 3 times a day' }],
    signature: null,
  });
  await page.evaluate(([d, s]) => {
    localStorage.setItem('rxBuilderSave_v2', d!);
    localStorage.setItem('rxSignatureData', s!);
  }, [draft, png]);
  await page.goto('/');
  await expect(page.getByText('Brought over from the earlier Rx Builder: your details, your signature and the unfinished prescription for Maria Santos with 1 medicine.')).toBeVisible();
  await shot(page, '9-brought-over');
  await button(page, 'Show').click();
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await expect(field(page, 'Date')).toHaveValue(await page.evaluate(() => new Date().toLocaleDateString('en-CA')));
  await expect(page.getByRole('img', { name: 'Your signature' })).toBeVisible();

  const onPage = async () => {
    await button(page, 'View page').click();
    const frame = page.getByRole('main').locator('svg.rx-page');
    await expect(frame.getByText('Maria Santos')).toBeVisible();
    await expect(frame.getByRole('img', { name: 'Signature' })).toBeVisible();
  };
  await onPage();
  await shot(page, '10-brought-over-page');
  await page.goBack();
  await button(page, 'Save').click();
  await setPassphrase(page);
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();
  await page.getByRole('button', { name: 'Remove signature' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove signature' }).click();
  await button(page, 'New prescription').click();
  await page.getByRole('button', { name: 'Clear and start new' }).click();
  await button(page, 'Saved patients').click();
  await page.getByRole('button', { name: /^Open Maria Santos/ }).click();
  await expect(field(page, 'Sig 1')).toHaveValue('1 capsule 3 times a day');
  await onPage();

  // Never a second time, and never over the form that is there now.
  await page.goBack();
  await field(page, 'Patient name').fill('Pedro Reyes');
  await page.goto('/');
  await page.reload();
  await toForm(page);
  await expect(field(page, 'Patient name')).toHaveValue('Pedro Reyes');
  await expect(page.getByText(/Brought over/)).toHaveCount(0);
  expect(await page.evaluate(() => [localStorage.getItem('rxBuilderSave_v2'), localStorage.getItem('rxSignatureData')])).toEqual([draft, png]);
});

test('a form that is already there is not replaced by the earlier app’s', async ({ page }) => {
  await toForm(page);
  await write(page, 'Pedro Reyes');
  await page.evaluate(() => localStorage.setItem('rxBuilderSave_v2', '{"meta":{"ptName":"Maria Santos"}}'));
  await page.reload();
  await expect(field(page, 'Patient name')).toHaveValue('Pedro Reyes');
  await expect(page.getByText(/Brought over/)).toHaveCount(0);

  // It is offered instead, and taking it can be undone.
  await page.getByRole('button', { name: 'Bring over' }).click();
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(field(page, 'Patient name')).toHaveValue('Pedro Reyes');
  await page.reload();
  await expect(field(page, 'Patient name')).toHaveValue('Pedro Reyes');
  await expect(page.getByRole('button', { name: 'Bring over' })).toHaveCount(0);

  // Saved again from a tab of the earlier app that was still open: offered until it is dealt with.
  await page.evaluate(() => localStorage.setItem('rxBuilderSave_v2', '{"meta":{"ptName":"Ana Cruz"}}'));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Bring over' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Close message' }).click();
  await page.reload();
  await expect(field(page, 'Patient name')).toHaveValue('Pedro Reyes');
  await expect(page.getByRole('button', { name: 'Bring over' })).toHaveCount(0);
});

const clearDatabase = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase('rx-patients');
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      }),
  );

test('patients removed by the browser are never shown as an empty list', async ({ page }) => {
  await saveFirst(page);
  await clearDatabase(page);
  await button(page, 'Saved patients').click();
  await expect(page.getByText(/could not be read.*browser has removed/)).toBeVisible();
  await expect(page.getByText('Nothing saved yet')).toHaveCount(0);
  await shot(page, '11-removed');
  await page.reload();
  await expect(page.getByText(/could not be read.*browser has removed/)).toBeVisible();
  // Saving starts a new list, and says so.
  await toForm(page);
  await button(page, 'Save').click();
  await expect(page.getByText(/This starts a new, empty list/)).toBeVisible();
  await setPassphrase(page);
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();
});

test('damaged records are counted, and the others are listed', async ({ page }) => {
  await saveFirst(page);
  await page.evaluate(async () => {
    await window.__rxBench!.savePatient(1);
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('rx-patients');
      request.onsuccess = () => resolve(request.result);
    });
    // Two records trade contents, as someone with access to the files could do.
    await new Promise<void>((resolve) => {
      const transaction = db.transaction('patients', 'readwrite');
      const store = transaction.objectStore('patients');
      const all = store.getAll();
      all.onsuccess = () => {
        const [a, b] = all.result;
        store.put({ ...a, iv: b.iv, data: b.data });
      };
      transaction.oncomplete = () => resolve();
    });
    db.close();
  });
  await button(page, 'Saved patients').click();
  await expect(page.getByText('1 saved patient is damaged and cannot be read.')).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(1);
});

test('blocked storage: writing and printing work, Save and Saved say why not', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('denied', 'SecurityError');
    };
  });
  await toForm(page);
  await write(page, 'Maria Santos');
  await button(page, 'Save').click();
  await expect(page.getByText(/^Not saved\. This browser blocks storage/)).toBeVisible();
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await button(page, 'Saved patients').click();
  await expect(page.getByText(/could not be read. This browser blocks storage/)).toBeVisible();
  await expect(page.getByText('Nothing saved yet')).toHaveCount(0);
});

test('full storage: nothing is half saved and what was there stays', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test make the storage small.');
  const device = await context.newCDPSession(page);
  await device.send('Storage.overrideQuotaForOrigin', { origin: test.info().project.use.baseURL!, quotaSize: 12_000_000 });
  await saveFirst(page);
  const error = await page.evaluate(async () => {
    try {
      for (let n = 0; n < 20_000; n += 100) await Promise.all(Array.from({ length: 100 }, (_, i) => window.__rxBench!.savePatient(n + i)));
      return 'none';
    } catch (reason) {
      return (reason as Error).message;
    }
  });
  expect(error).toMatch(/storage is full/);
  await button(page, 'Saved patients').click();
  await page.getByRole('searchbox', { name: 'Search saved patients' }).fill('maria');
  await expect(page.getByRole('listitem').getByText('Zinc oxide')).toBeVisible();
});

test('a tab closed while saving leaves whole records only', async ({ page, context }) => {
  await saveFirst(page);
  await page.evaluate(() => {
    for (let n = 1; n <= 400; n++) void window.__rxBench!.savePatient(n);
  });
  await page.close();
  const again = await context.newPage();
  await toForm(again);
  const rows = () =>
    again.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const request = indexedDB.open('rx-patients');
        request.onsuccess = () => resolve(request.result);
      });
      const count = (store: string) =>
        new Promise<number>((resolve) => {
          const request = db.transaction(store).objectStore(store).count();
          request.onsuccess = () => resolve(request.result);
        });
      const counts = [await count('patients'), await count('prescriptions')];
      db.close();
      return counts;
    });
  const [patients, prescriptions] = await rows();
  expect(patients).toBe(prescriptions);
  await button(again, 'Saved patients').click();
  await unlock(again);
  await expect(again.getByText(new RegExp(`^${patients} patients?, last saved first`))).toBeVisible();
  await expect(again.getByText(/damaged/)).toHaveCount(0);
});

async function openTwo(page: Page, context: BrowserContext) {
  await toForm(page);
  const other = await context.newPage();
  await toForm(other);
  return other;
}

test('two tabs: one passphrase, and erasing in one is noticed in the other', async ({ page, context }) => {
  const other = await openTwo(page, context);
  await write(page, 'Maria Santos');
  await button(page, 'Save').click();
  await button(other, 'Use the other tab’s').click();
  await button(other, 'Save').click();
  await expect(sheet(other, 'Protect saved patients')).toBeVisible();
  await setPassphrase(page);
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();
  // The other tab was about to choose one too. It asks for the one that exists now.
  await unlock(other);
  await expect(other.getByText(/^Saved on this device/)).toBeVisible();

  await button(other, 'Saved patients').click();
  await expect(other.getByText('1 patient, last saved first')).toBeVisible();
  await page.reload();
  await button(page, 'Saved patients').click();
  await button(page, 'Forgot the passphrase?').click();
  await page.getByRole('button', { name: 'Erase and reset' }).click();
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
  await expect(other.getByText('Maria Santos')).toHaveCount(0);
  await expect(other.getByText('Nothing saved yet')).toBeVisible();
});

test('the unencrypted store of the trial build is removed', async ({ page }) => {
  await page.goto('/manifest.json');
  await page.evaluate(() => new Promise<void>((resolve) => {
    const request = indexedDB.open('rx-expo-fhir', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('Patient');
    request.onsuccess = () => (request.result.close(), resolve());
  }));
  await page.goto('/');
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name))).not.toContain('rx-expo-fhir');
});

test('2,000 patients', async ({ page }) => {
  test.setTimeout(180_000);
  await saveFirst(page);
  await page.evaluate(async () => {
    for (let from = 1; from < 2000; from += 50) await Promise.all(Array.from({ length: Math.min(50, 2000 - from) }, (_, i) => window.__rxBench!.savePatient(from + i)));
  });
  await page.reload();
  await button(page, 'Saved patients').click();
  await field(page, 'Passphrase').fill(PASSPHRASE);
  /** From a press or a letter to the moment the text is on the page. */
  const time = (act: 'unlock' | 'search', text: string) =>
    page.evaluate(
      ([what, wanted]) =>
        new Promise<number>((resolve) => {
          const start = performance.now();
          const watcher = new MutationObserver(() => {
            if (!document.body.innerText.includes(wanted!)) return;
            watcher.disconnect();
            requestAnimationFrame(() => resolve(performance.now() - start));
          });
          watcher.observe(document.body, { subtree: true, childList: true, characterData: true });
          if (what === 'unlock') document.querySelector<HTMLElement>('dialog form [role=button][aria-label=Unlock], dialog form button[aria-label=Unlock]')!.click();
          else {
            const input = document.querySelector<HTMLInputElement>('#saved-search')!;
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'patient 1999');
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }),
      [act, text],
    );
  const listed = await time('unlock', '2,000 patients, last saved first');
  const searched = await time('search', '1 of 2,000 patients');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Search saved patients' }).fill('');
  await expect(page.getByRole('listitem').first()).toBeVisible();
  // Only the rows near the screen exist, or a phone would struggle.
  expect(await page.getByRole('listitem').count()).toBeLessThan(100);
  await shot(page, '12-many');
  console.log(test.info().project.name, `unlock and list 2,000: ${Math.round(listed)} ms, search: ${Math.round(searched)} ms`);
  expect(listed).toBeLessThan(5000);
  expect(searched).toBeLessThan(1000);
});
