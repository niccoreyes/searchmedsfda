import { expect, test as base, type Page } from '@playwright/test';

import { setPassphrase, unlock } from './passphrase';
import { SmartServer } from './smartServer';

const test = base.extend<{ ehr: SmartServer; blocked: { expected: boolean }; others: { expected: boolean } }>({
  ignoreHTTPSErrors: true,
  /** Set by a test that runs into the security policy, or opens a tab, on purpose. */
  blocked: async ({}, use) => use({ expected: false }),
  others: async ({}, use) => use({ expected: false }),
  ehr: [
    async ({ page, context, baseURL, blocked, others }, use) => {
      const problems: string[] = [];
      const ehr = await new SmartServer(baseURL!).start();
      context.on('page', (other) => other !== page && !others.expected && problems.push('A window was opened.'));
      page.on('pageerror', (error) => !/ResizeObserver loop/.test(String(error)) && problems.push(String(error)));
      page.on('console', (message) => {
        const text = message.text();
        if (/secret-|Santos|Cruz/.test(text)) problems.push(`Logged: ${text}`);
        if (/Content.Security.Policy/i.test(text)) return void (blocked.expected || problems.push(text));
        if (message.type() === 'error' && !/ERR_|Failed to load resource|access.control|Load failed/i.test(text)) problems.push(text);
      });
      page.on('framenavigated', (frame) => /secret-|Santos/.test(frame.url()) && problems.push(`In the address: ${frame.url()}`));
      await context.route('https://tx.fhirlab.net/**', (route) =>
        route.fulfill({ json: { resourceType: 'CodeSystem', version: '2026.12.10.0810', count: 65476 }, headers: { 'Access-Control-Allow-Origin': '*' } }),
      );
      await use(ehr);
      await ehr.stop();
      expect(problems).toEqual([]);
      expect(ehr.mistakes).toEqual([]);
      expect(ehr.seenReferrers.filter((address) => address.includes('localhost:') && !address.startsWith(ehr.origin))).toEqual([]);
    },
    { auto: true },
  ],
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-smart-${name}.png`, animations: 'disabled' });
const connected = (page: Page) => page.getByText(/^Connected to localhost:\d+, for Ana Santos\.$/);

async function connectFromAbout(page: Page, ehr: SmartServer) {
  await page.goto('/#about-record');
  await button(page, 'Connect to a health record').click();
  await field(page, 'FHIR server address').fill(ehr.iss);
  await button(page, 'Continue').click();
}
const allow = (page: Page) => page.getByRole('link', { name: 'Allow' }).click();

/** Opened from the record of Ana, with one medicine and one lab test on her form. */
async function writeForAna(page: Page, ehr: SmartServer, local = false) {
  await page.goto(ehr.launch('ana'));
  await button(page, 'Continue').click();
  await allow(page);
  await button(page, 'Put on this form').click();
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill('Zinc oxide');
  if (local) {
    // A verified requester is on the form already.
    await page.getByRole('button', { name: /^(Add your details|Edit prescriber)$/ }).click();
    await field(page, 'Prescriber name').fill('Local Example');
  }
}
async function addTest(page: Page, name = 'cbc') {
  await page.evaluate(() => (location.hash = 'labs'));
  const box = page.getByRole('combobox', { name: 'Add a test' });
  await box.fill(name);
  await box.press('Enter');
}

test('the usual page cannot reach a record server, and nothing is asked of anyone', async ({ page, ehr }) => {
  const policy = async (path: string) => (await page.request.get(path)).headers()['content-security-policy']!;
  expect(await policy('/')).toContain("connect-src 'self' https://tx.fhirlab.net https://tx.ontoserver.csiro.au;");
  expect(await policy('/index.html')).toContain("connect-src 'self' https://tx.fhirlab.net https://tx.ontoserver.csiro.au;");
  expect(await policy('/ehr.html')).toBe((await policy('/')).replace('https://tx.fhirlab.net https://tx.ontoserver.csiro.au;', 'https:;'));
  await page.goto('/#rx');
  await expect(field(page, 'Patient name')).toBeVisible();
  await expect(button(page, 'Send to the record')).toHaveCount(0);
  await expect(page.getByText(/Connected to/)).toHaveCount(0);
  // Without anything to do there, the page for health records gives way to the usual one.
  await page.goto('/ehr.html#rx');
  await page.waitForURL(/\/#rx$/);
  expect(ehr.authorized).toEqual([]);
});

test('connects from About in the same window and shows who it is before the form changes', async ({ page, ehr }) => {
  await connectFromAbout(page, ehr);
  await expect(page.getByRole('heading', { name: 'Sample record' })).toBeVisible();
  expect(ehr.authorized[0]!.get('scope')).toBe('launch/patient patient/Patient.r patient/MedicationRequest.cs patient/ServiceRequest.cs');
  await allow(page);
  const who = sheet(page, 'Patient in the record');
  await expect(who).toContainText('Ana Santos');
  await expect(who).toContainText('Born 1980-03-04');
  expect(new URL(page.url()).search).toBe('');
  await shot(page, 'patient');
  await button(page, 'Put on this form').click();
  await page.evaluate(() => (location.hash = 'rx'));
  await expect(field(page, 'Patient name')).toHaveValue('Ana Santos');
  await expect(field(page, 'Patient address')).toHaveValue('12 Example Street, Manila');
  await expect(field(page, 'Age')).toHaveValue(/^\d\d$/);
  await expect(page.getByRole('radio', { name: 'Female' })).toBeChecked();
  await expect(connected(page)).toBeVisible();
  await shot(page, 'connected');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('secret-');

  // It lasts through a reload, and Disconnect leaves nothing of it behind.
  await page.reload();
  await expect(connected(page)).toBeVisible();
  await button(page, 'Disconnect from the health record').click();
  await page.waitForURL(/\/#rx$/);
  await expect(field(page, 'Patient name')).toHaveValue('Ana Santos');
  await expect(connected(page)).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('secret-');
  expect(ehr.orders).toEqual([]);
});

test('LDH goes to the record by name, without a LOINC code', async ({ page, ehr }) => {
  await writeForAna(page, ehr);
  await addTest(page, 'LDH');
  await button(page, 'Send to the record').click();
  const question = sheet(page, 'Send to the record?');
  // Read from the orders themselves.
  await expect(question).toContainText('LDH');
  await expect(question).toContainText('Zinc oxide');
  await expect(question).not.toContainText('LOINC');
});

test('a record system opens the app: asked about once, then straight on', async ({ page, ehr }) => {
  await page.goto(ehr.launch('ana'));
  await expect(sheet(page, 'Open from this health record?')).toContainText(new URL(ehr.origin).host);
  expect(new URL(page.url()).search).toBe('');
  expect(ehr.authorized).toEqual([]);
  await shot(page, 'launch');
  await button(page, 'Continue').click();
  await allow(page);
  await button(page, 'Put on this form').click();
  await expect(connected(page)).toBeVisible();

  // Another patient: nothing is asked about the server, and Ana's form stays until a tap.
  await page.goto(ehr.launch('ben'));
  await allow(page);
  const who = sheet(page, 'Patient in the record');
  await expect(who).toContainText('Ben Cruz');
  // Nothing was written for her yet, so there is nothing to say about it.
  await expect(who).not.toContainText('Ana Santos');
  await expect(button(page, 'Put on this form')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(field(page, 'Patient name')).toHaveValue('Ana Santos');
  await expect(page.getByText(/where Ben Cruz is open\. This form belongs to another chart/)).toBeVisible();
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill('Zinc oxide');
  await button(page, 'Send to the record').click();
  await expect(page.getByText(/^Not sent\. This form belongs to another chart/)).toBeVisible();
  await button(page, 'Use this patient, Ben Cruz').click();
  await button(page, 'Start a new form').click();
  await expect(field(page, 'Patient name')).toHaveValue('Ben Cruz');
  await expect(field(page, 'Generic name 1')).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(field(page, 'Patient name')).toHaveValue('Ana Santos');
  await expect(page.getByRole('group', { name: 'Medicine 1' })).toContainText('Zinc oxide');
  expect(ehr.bundles).toEqual([]);
});

test('sends after prescriber confirmation, says what became of each order and never writes one twice', async ({ page, ehr }) => {
  await writeForAna(page, ehr, true);
  await addTest(page);
  ehr.refuseType = 'ServiceRequest';
  await button(page, 'Send to the record').click();
  const question = sheet(page, 'Send to the record?');
  await expect(question).toContainText(ehr.iss);
  await expect(question).toContainText('Ana Santos');
  await expect(question).toContainText('Zinc oxide');
  await shot(page, 'send');
  await button(page, 'Cancel').click();
  expect(ehr.bundles).toEqual([]);

  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 2 orders').click();
  const result = sheet(page, 'Not all of it was sent');
  await expect(result.getByText('Sent.', { exact: true })).toHaveCount(1);
  await expect(result).toContainText('Not sent. This clinic takes no such orders.');
  await shot(page, 'result');
  ehr.refuseType = '';
  await button(page, 'Try 1 order again').click();
  await expect(sheet(page, 'Sent to the record')).toContainText('All of it is in');
  await button(page, 'Done').click();
  expect(ehr.orders.map((order) => order.resourceType)).toEqual(['MedicationRequest', 'ServiceRequest']);
  expect(ehr.orders[0]).toMatchObject({ subject: { reference: 'Patient/ana' }, encounter: { reference: 'Encounter/visit-1' }, medicationCodeableConcept: { text: 'Zinc oxide' } });

  // Pressed again: nothing is left to send. After a reload the record itself recognises the orders.
  await button(page, 'Send to the record').click();
  await expect(page.getByText('Sent before.')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^Send \d/ })).toHaveCount(0);
  await page.reload();
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 2 orders').click();
  await expect(page.getByText(/^Already in localhost:\d+, not written again/)).toHaveCount(2);
  expect(ehr.orders).toHaveLength(2);
});

for (const lost of ['gateway', 'page'] as const) test(`when the answer is lost (${lost}), trying again writes nothing twice`, async ({ page, ehr }) => {
  await writeForAna(page, ehr, true);
  ehr.loseAnswer = lost;
  // Not every server heeds the condition in the request.
  ehr.ignoresConditions = true;
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 1 order').click();
  await expect(page.getByText(/^Not confirmed\./)).toBeVisible();
  ehr.loseAnswer = false;
  await button(page, 'Try 1 order again').click();
  await expect(page.getByText(/^Already in localhost:\d+, not written again/)).toBeVisible();
  expect(ehr.orders).toHaveLength(1);
});

/** Sends one medicine, loses the answer, and loads the page again, so that only the record knows about it. */
async function sendAndForget(page: Page, ehr: SmartServer) {
  await writeForAna(page, ehr, true);
  await field(page, 'Sig 1').fill('once a day');
  ehr.loseAnswer = 'gateway';
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 1 order').click();
  await expect(page.getByText(/^Not confirmed\./)).toBeVisible();
  ehr.loseAnswer = false;
  await button(page, 'Done').click();
  await page.reload();
  await expect(connected(page)).toBeVisible();
}
async function sendAgain(page: Page) {
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 1 order').click();
}

for (const [how, hides] of [['found by the search', false], ['refused by the record', true]] as const) {
  test(`an order changed after a lost answer is never shown as sent (${how})`, async ({ page, ehr }) => {
    await sendAndForget(page, ehr);
    ehr.hides = hides;
    await field(page, 'Sig 1').fill('three times a day');
    await sendAgain(page);
    const result = sheet(page, 'Not all of it was sent');
    await expect(result.getByText(/^Not sent\. localhost:\d+ still has an earlier version of this order: change it there\.$/)).toBeVisible();
    await expect(page.getByText(/All of it is in|^Sent\.|^Already in/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Try/ })).toHaveCount(0);
    await shot(page, 'earlier-version');
    await button(page, 'Done').click();
    // Asked again, it still does not pass as sent.
    await sendAgain(page);
    await expect(sheet(page, 'Not all of it was sent')).toBeVisible();
    expect(ehr.orders.map((order) => order.dosageInstruction[0].text)).toEqual(['once a day']);
    await button(page, 'Done').click();

    // Put back as it was, it is the order the record has.
    ehr.hides = false;
    await field(page, 'Sig 1').fill('once a day');
    await sendAgain(page);
    await expect(sheet(page, 'Sent to the record')).toContainText('All of it is in');
    expect(ehr.orders).toHaveLength(1);
  });
}

test('a record that replaces orders: a changed one is sent in place of the earlier one, and a cancelled one again', async ({ page, ehr }) => {
  ehr.replaces = true;
  await writeForAna(page, ehr, true);
  await field(page, 'Sig 1').fill('once a day');
  await sendAgain(page);
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  await button(page, 'Done').click();

  // Changed on the same page, then again after a reload, when only the record knows about it.
  for (const [sig, reload] of [['twice a day', false], ['three times a day', true]] as const) {
    if (reload) {
      await page.reload();
      await expect(connected(page)).toBeVisible();
    }
    await field(page, 'Sig 1').fill(sig);
    await button(page, 'Send to the record').click();
    await expect(page.getByText(/^Changed: localhost:\d+ has an earlier version\./)).toBeVisible();
    await expect(page.getByText(/replaces the earlier one in localhost/)).toBeVisible();
    await expect(page.getByText(/cannot change/)).toHaveCount(0);
    const replace = page.getByRole('button', { name: /^Replace in localhost:\d+$/ });
    await button(page, 'Confirm local prescriber').click();
    if (reload) await shot(page, 'replace');
    await replace.click();
    await expect(sheet(page, 'Sent to the record').getByText(/^Replaced in localhost:\d+\./)).toBeVisible();
    await button(page, 'Done').click();
  }
  const said = () => ehr.orders.map((order) => [order.status, order.dosageInstruction[0].text]);
  expect(said()).toEqual([['cancelled', 'once a day'], ['cancelled', 'twice a day'], ['active', 'three times a day']]);

  // Unchanged, nothing is left to send.
  await button(page, 'Send to the record').click();
  await expect(page.getByText(/^(Sent before\.|Already in localhost)/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Send|Replace)/ }).filter({ hasNotText: 'Send to the record' })).toHaveCount(0);
  await button(page, 'Done').click();

  // Cancelled there, the same order goes again.
  ehr.orders.at(-1)!.status = 'cancelled';
  await sendAgain(page);
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  expect(said().filter(([status]) => status === 'active')).toEqual([['active', 'three times a day']]);
});

for (const medication of ['never', 'from the start', 'after the first send'] as const) test(`current orders are loaded from the record, and only what was edited is sent, in place of the earlier one (takes a Medication: ${medication})`, async ({ page, ehr }) => {
  ehr.takesMedication = medication === 'from the start';
  ehr.replaces = true;
  ehr.lists = true;
  await writeForAna(page, ehr, true);
  await field(page, 'Sig 1').fill('once a day');
  await addTest(page);
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 2 orders').click();
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  await button(page, 'Done').click();
  if (medication === 'after the first send') ehr.takesMedication = true;
  const shape = () => ehr.orders.filter((order) => order.resourceType === 'MedicationRequest').map((order) => (order.medicationReference ? 'Medication' : 'concept'));
  expect(shape()).toEqual([medication === 'from the start' ? 'Medication' : 'concept']);

  // A new form for the same patient, with work on it that is not saved.
  await page.goto(ehr.launch('ana'));
  await allow(page);
  await page.evaluate(() => (location.hash = 'rx'));
  await field(page, 'Sig 1').fill('twice a day');
  await button(page, 'Load current orders').click();
  const orders = sheet(page, 'Orders in the record');
  await expect(orders).toContainText('Zinc oxide: once a day');
  await expect(orders).toContainText('Test: CBC');
  await expect(orders).toContainText('not saved');
  await expect(orders).toContainText('does not cancel it');
  await shot(page, 'load');
  await button(page, 'Replace the form and load').click();
  await expect(field(page, 'Sig 1')).toHaveValue('once a day');

  // Unchanged, nothing goes.
  const written = ehr.bundles.length;
  await button(page, 'Send to the record').click();
  await expect(page.getByText(/^As loaded from localhost/)).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^(Send \d|Replace in|Send and replace)/ })).toHaveCount(0);
  await button(page, 'Done').click();
  expect(ehr.bundles.length).toBe(written);

  // Edited, it takes the place of the earlier one. The test stays as it is.
  await page.reload();
  await field(page, 'Sig 1').fill('three times a day');
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await page.getByRole('button', { name: /^Replace in localhost:\d+$/ }).click();
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  await button(page, 'Done').click();
  expect(ehr.orders.map((order) => [order.resourceType, order.status, order.dosageInstruction?.[0].text])).toEqual([
    ['MedicationRequest', 'cancelled', 'once a day'],
    ['ServiceRequest', 'active', undefined],
    ['MedicationRequest', 'active', 'three times a day'],
  ]);
  expect(ehr.bundles.at(-1)!.entry).toHaveLength(1);
  expect(shape().at(-1)).toBe(medication === 'never' ? 'concept' : 'Medication');

  // Removed here, it stays there, and the question says so.
  await page.getByRole('group', { name: 'Medicine 1' }).getByRole('button', { name: /^Remove/ }).click();
  await button(page, 'Send to the record').click();
  await expect(page.getByText(/Lines you removed here are still in localhost/)).toBeVisible();
});

test('orders another app wrote load page by page, and a changed one is never written a second time', async ({ page, ehr }) => {
  ehr.lists = true;
  ehr.pageSize = 1;
  const order = (id: string, text: string) => ({ resourceType: 'MedicationRequest', id, status: 'active', intent: 'order', subject: { reference: 'Patient/ana' }, authoredOn: '2019-04-05', medicationCodeableConcept: { text }, dosageInstruction: [{ text: 'once a day' }] });
  ehr.orders.push(order('a', 'Sample one 10 mg tablet'), order('b', 'Sample two 5 mg capsule'));
  await page.goto(ehr.launch('ana'));
  await button(page, 'Continue').click();
  await allow(page);
  await button(page, 'Put on this form').click();
  await button(page, 'Load current orders').click();
  const orders = sheet(page, 'Orders in the record');
  await expect(orders).toContainText('Sample one 10 mg tablet: once a day');
  await expect(orders).toContainText('Sample two 5 mg capsule: once a day');
  await expect(orders).toContainText('Not written in Rx Builder');
  await expect(orders).toContainText('cannot be sent back');
  await shot(page, 'load-elsewhere');
  await button(page, 'Load on the form').click();
  await expect(field(page, 'Sig 1')).toHaveValue('once a day');

  await field(page, 'Sig 1').fill('twice a day');
  await page.getByRole('button', { name: /^(Add your details|Edit prescriber)$/ }).click();
  await field(page, 'Prescriber name').fill('Alex Example');
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 1 order').click();
  await expect(page.getByText(/cannot replace it there\. Nothing was added/)).toBeVisible();
  expect(ehr.bundles).toEqual([]);
});

/** A chart of Ana with one medicine and one lab request, and the list of its orders open. */
async function listForAna(page: Page, ehr: SmartServer) {
  ehr.lists = true;
  const base = { status: 'active', intent: 'order', subject: { reference: 'Patient/ana' }, authoredOn: '2019-04-05' };
  ehr.orders.push(
    { ...base, resourceType: 'MedicationRequest', id: 'order-0', medicationCodeableConcept: { text: 'Sample one 10 mg tablet' }, dosageInstruction: [{ text: 'once a day' }] },
    { ...base, resourceType: 'ServiceRequest', id: 'order-1', code: { text: 'Sample count' } },
  );
  await page.goto(ehr.launch('ana'));
  await button(page, 'Continue').click();
  await allow(page);
  await button(page, 'Put on this form').click();
  await button(page, 'Load current orders').click();
  const orders = sheet(page, 'Orders in the record');
  await expect(orders).toContainText('Sample one 10 mg tablet: once a day');
  return orders;
}
const removeButton = (page: Page, text: string) => button(page, `Remove from the record: ${text}`);
const MEDICINE = 'Sample one 10 mg tablet: once a day';
const REQUEST = 'Request: Sample count';
const confirm = (page: Page) => button(page, 'Remove from the record').click();

test('an order is removed from the record only after saying what will be, by changing its status alone', async ({ page, ehr }) => {
  ehr.updates = true;
  const orders = await listForAna(page, ehr);
  await shot(page, 'remove-list');
  await removeButton(page, MEDICINE).click();
  const question = sheet(page, 'Remove from the record?');
  await expect(question).toContainText(MEDICINE);
  await expect(question).toContainText('Ana Santos');
  await expect(question).toContainText('cannot be undone');
  await shot(page, 'remove-question');
  await button(page, 'Keep it').click();
  expect(ehr.changes).toEqual([]);

  await removeButton(page, MEDICINE).click();
  await confirm(page);
  await expect(orders).toContainText(`Removed from`);
  await expect(removeButton(page, MEDICINE)).toHaveCount(0);
  await removeButton(page, REQUEST).click();
  await confirm(page);
  await expect(orders).toContainText(`${new URL(ehr.iss).host}: ${REQUEST}`);
  await expect(removeButton(page, REQUEST)).toHaveCount(0);
  expect(ehr.orders.map(({ status }) => status)).toEqual(['cancelled', 'revoked']);
  expect(ehr.changes.map(({ path, match }) => [path, match])).toEqual([['/fhir/MedicationRequest/order-0', 'W/"1"'], ['/fhir/ServiceRequest/order-1', 'W/"1"']]);
  expect(ehr.bundles).toEqual([]);
});

test('a loaded line taken off the form stays in the record; removing it there takes it off the form', async ({ page, ehr }) => {
  ehr.updates = true;
  await listForAna(page, ehr);
  await button(page, 'Load on the form').click();
  await expect(field(page, 'Sig 1')).toHaveValue('once a day');
  await button(page, 'Load current orders').click();
  await removeButton(page, MEDICINE).click();
  await expect(sheet(page, 'Remove from the record?')).toContainText('also taken off the form');
  await confirm(page);
  await button(page, 'Cancel').click();
  await expect(field(page, 'Sig 1')).toHaveCount(0);
  expect(ehr.changes).toHaveLength(1);

  // The lab request is taken off the form only. Nothing is asked of the record.
  await page.evaluate(() => (location.hash = 'labs'));
  await page.getByRole('button', { name: /^Remove/ }).first().click();
  await page.waitForTimeout(500);
  expect(ehr.changes).toHaveLength(1);
  expect(ehr.orders[1]!.status).toBe('active');
});

for (const [answer, says] of [
  [403, 'does not let Rx Builder remove it'],
  [404, 'no longer has it'],
  [409, 'Answer 409.'],
  [422, 'Not removed. Answer 422.'],
  [428, 'Not removed. Answer 428.'],
] as const) {
  test(`a removal answered with ${answer} says so, is not tried again and changes nothing`, async ({ page, ehr }) => {
    ehr.updates = true;
    ehr.puts = [answer];
    const orders = await listForAna(page, ehr);
    await removeButton(page, MEDICINE).click();
    await confirm(page);
    await expect(orders).toContainText(says);
    await expect(removeButton(page, MEDICINE)).toBeVisible();
    expect(ehr.changes).toHaveLength(1);
    expect(ehr.orders[0]!.status).toBe('active');
  });
}

test('a connection that has ended removes nothing and asks for the chart again', async ({ page, ehr }) => {
  ehr.updates = true;
  await listForAna(page, ehr);
  await removeButton(page, MEDICINE).click();
  ehr.endAccess();
  await confirm(page);
  await expect(page.getByText(/has ended, and the removal was not confirmed/)).toBeVisible();
  expect(ehr.orders[0]!.status).toBe('active');
});

for (const [changed, values, now] of [
  ['content and version', { dosageInstruction: [{ text: 'twice a day' }] }, 'Sample one 10 mg tablet: twice a day'],
  ['version alone', {}, 'Sample one 10 mg tablet: once a day'],
] as const) {
  test(`an order whose ${changed} changed after it was read is shown as it is now, and removed only if confirmed again`, async ({ page, ehr }) => {
    ehr.updates = true;
    const orders = await listForAna(page, ehr);
    await removeButton(page, MEDICINE).click();
    ehr.touch(ehr.orders[0]!, values);
    await confirm(page);
    const question = sheet(page, 'Remove from the record?');
    await expect(question).toContainText('It changed in');
    await expect(question).toContainText(now);
    expect(ehr.orders[0]!.status).toBe('active');
    await confirm(page);
    await expect(orders).toContainText('Removed from');
    expect(ehr.changes.map(({ match }) => match)).toEqual(['W/"1"', 'W/"2"']);
  });
}

test('an order somebody else cancelled meanwhile counts as removed', async ({ page, ehr }) => {
  ehr.updates = true;
  // A record that does not answer 200 to a repeated removal.
  ehr.puts = [412];
  const orders = await listForAna(page, ehr);
  await removeButton(page, MEDICINE).click();
  ehr.touch(ehr.orders[0]!, { status: 'cancelled' });
  await confirm(page);
  await expect(orders).toContainText('Removed from');
});

test('a failure or a lost answer is tried once more, and what stays unknown is said', async ({ page, ehr }) => {
  ehr.updates = true;
  const orders = await listForAna(page, ehr);
  ehr.puts = [500, 503];
  await removeButton(page, MEDICINE).click();
  await confirm(page);
  await expect(sheet(page, 'Remove from the record?')).toContainText('not known whether it was removed');
  expect(ehr.changes).toHaveLength(2);
  // Done, but the answer never arrives: the same request again settles it.
  ehr.puts = ['lost'];
  await button(page, 'Try again').click();
  await expect(orders).toContainText('Removed from');
  expect(ehr.orders[0]!.status).toBe('cancelled');
});

for (const without of ['permission', 'the scope named', 'update in its statement'] as const) {
  test(`a record without ${without} offers no removal and is otherwise used as before`, async ({ page, ehr }) => {
    ehr.updates = without !== 'the scope named';
    if (without === 'permission') ehr.grant = (scope) => scope.split(' ').filter((one) => !one.endsWith('.ru')).join(' ');
    if (without === 'update in its statement') ehr.saysUpdate = false;
    const orders = await listForAna(page, ehr);
    await expect(orders).toContainText(REQUEST);
    await expect(orders.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
    expect(ehr.authorized[0]!.get('scope')!.includes('.ru')).toBe(without !== 'the scope named');
    await button(page, 'Load on the form').click();
    await expect(field(page, 'Sig 1')).toHaveValue('once a day');
    expect(ehr.changes).toEqual([]);
  });
}

test('an order that says not to give something is never offered', async ({ page, ehr }) => {
  ehr.updates = true;
  ehr.orders.push({ resourceType: 'MedicationRequest', status: 'active', intent: 'order', doNotPerform: true, subject: { reference: 'Patient/ana' }, medicationCodeableConcept: { text: 'Sample forbidden' } });
  const orders = await listForAna(page, ehr);
  await expect(orders).not.toContainText('Sample forbidden');
});

test('a record that does not answer about itself still lists its orders, without removal', async ({ page, ehr }) => {
  ehr.updates = true;
  ehr.silentAboutItself = 'hang up';
  const orders = await listForAna(page, ehr);
  await expect(orders).toContainText(REQUEST);
  await expect(orders.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
});

test('a connection that ends after a lost answer does not claim that nothing was removed', async ({ page, ehr }) => {
  ehr.updates = true;
  ehr.puts = ['lost and ended'];
  await listForAna(page, ehr);
  await removeButton(page, MEDICINE).click();
  await confirm(page);
  await expect(page.getByText(/has ended, and the removal was not confirmed/)).toBeVisible();
  await expect(page.getByText(/^Not removed/)).toHaveCount(0);
});

test('a record system that was given the front address still opens the app', async ({ page, ehr }) => {
  await page.goto(ehr.launch('ana').replace('/ehr.html', '/'));
  await button(page, 'Continue').click();
  await allow(page);
  await button(page, 'Put on this form').click();
  await expect(connected(page)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/ehr.html');
});

test('each kind of order says by itself why it cannot be shown', async ({ page, ehr }) => {
  ehr.lists = true;
  ehr.unsearchable = ['ServiceRequest'];
  ehr.failSearch = 'MedicationRequest';
  await writeForAna(page, ehr, true);
  await button(page, 'Load current orders').click();
  const orders = sheet(page, 'Orders in the record');
  await expect(orders).toContainText('Medicines could not be read');
  await expect(orders).toContainText('Lab tests: localhost');
  await expect(orders).toContainText('does not offer a way to list them');
  await expect(orders).not.toContainText('no current orders');
});

test('says so when the record cannot be asked about something sent earlier', async ({ page, ehr }) => {
  ehr.replaces = true;
  await writeForAna(page, ehr, true);
  await addTest(page);
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 2 orders').click();
  await button(page, 'Done').click();
  ehr.failSearch = 'ServiceRequest';
  await button(page, 'Send to the record').click();
  await expect(page.getByText(/could not be checked just now/)).toBeVisible();
});

test('a signed-in requester fills an empty form, and a chosen difference is asked about once', async ({ page, ehr }) => {
  ehr.identity = true;
  ehr.licence = '0012345';
  await writeForAna(page, ehr);
  await button(page, 'Send to the record').click();
  const question = sheet(page, 'Send to the record?');
  await expect(question).toContainText('On this form: Alex Example');
  await expect(question).not.toContainText('Not the same as in the record');
  await expect(button(page, 'Send 1 order')).toBeEnabled();
  await button(page, 'Cancel').click();

  await button(page, 'Edit prescriber').click();
  await field(page, 'Prescriber name').fill('Someone Else');
  await button(page, 'Send to the record').click();
  await expect(question).toContainText('Not the same as in the record: name.');
  await button(page, 'Use signed-in requester').click();
  await button(page, 'Cancel').click();
  await button(page, 'Send to the record').click();
  await expect(question).not.toContainText('Not the same as in the record');
  await expect(button(page, 'Send 1 order')).toBeEnabled();
});

test('a saved prescription that was sent can be opened, changed and put in place of the earlier one', async ({ page, ehr }) => {
  ehr.replaces = true;
  await writeForAna(page, ehr, true);
  await field(page, 'Sig 1').fill('once a day');
  await button(page, 'Save').click();
  await setPassphrase(page);
  await expect(page.getByText(/^Saved on this device\. Ana Santos/)).toBeVisible();
  await sendAgain(page);
  await button(page, 'Done').click();

  await button(page, 'Saved patients').click();
  await page.getByRole('button', { name: /^Open Ana Santos, / }).click();
  await field(page, 'Sig 1').fill('twice a day');
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await page.getByRole('button', { name: /^Replace in localhost:\d+$/ }).click();
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  expect(ehr.orders.map((order) => [order.status, order.dosageInstruction[0].text])).toEqual([['cancelled', 'once a day'], ['active', 'twice a day']]);
});

test('"already there" is not believed from a record that does not show the order', async ({ page, ehr }) => {
  await sendAndForget(page, ehr);
  ehr.hides = true;
  ehr.conflicts = false;
  await field(page, 'Sig 1').fill('three times a day');
  await sendAgain(page);
  await expect(sheet(page, 'Not all of it was sent').getByText(/^Not confirmed\. localhost:\d+ already has an order with this number/)).toBeVisible();
  await expect(page.getByText(/All of it is in|^Already in/)).toHaveCount(0);
});

test('a form of one chart never moves to another chart of the same name', async ({ page, ehr }) => {
  await writeForAna(page, ehr, true);
  await page.goto(ehr.launch('ana2'));
  await allow(page);
  const who = sheet(page, 'Patient in the record');
  await expect(who).toContainText('Born 1951-06-07');
  await expect(who).toContainText('The form belongs to another chart, of Ana Santos, with 1 medicine.');
  await expect(button(page, 'Put on this form')).toHaveCount(0);
  await expect(button(page, 'Start a new form')).toBeVisible();
  await shot(page, 'other-chart');

  // Left as it is, the form cannot be sent to the chart that is open.
  await page.keyboard.press('Escape');
  await expect(page.getByText(/where Ana Santos is open\. This form belongs to another chart\./)).toBeVisible();
  await button(page, 'Send to the record').click();
  await expect(page.getByText(/^Not sent\. This form belongs to another chart/)).toBeVisible();
  // Nor when its name is typed anew.
  await field(page, 'Patient name').fill('');
  await field(page, 'Patient name').fill('Ana Santos');
  await button(page, 'Use this patient, Ana Santos').click();
  await expect(button(page, 'Put on this form')).toHaveCount(0);

  await button(page, 'Start a new form').click();
  await expect(connected(page)).toBeVisible();
  await expect(field(page, 'Patient address')).toHaveValue('9 Other Street');
  await expect(page.getByRole('group', { name: 'Medicine 1' })).toHaveCount(0);

  // The draft of the first chart comes back whole, and still belongs to it.
  await button(page, 'Undo').click();
  await expect(page.getByRole('group', { name: 'Medicine 1' })).toContainText('Zinc oxide');
  await expect(field(page, 'Patient address')).toHaveValue('12 Example Street, Manila');
  await button(page, 'Send to the record').click();
  await expect(page.getByText(/^Not sent\. This form belongs to another chart/)).toBeVisible();
  expect(ehr.bundles).toEqual([]);

  await page.goto(ehr.launch('ana'));
  await allow(page);
  await expect(connected(page)).toBeVisible();
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 1 order').click();
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  expect(ehr.orders.map(({ subject }) => subject.reference)).toEqual(['Patient/ana']);
});

test('a form typed by hand may be put on a chart of that name, after the warning', async ({ page, ehr }) => {
  await page.goto('/#rx');
  await field(page, 'Patient name').fill('Ana Santos');
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill('Zinc oxide');
  await page.goto(ehr.launch('ana2'));
  await button(page, 'Continue').click();
  await allow(page);
  await expect(sheet(page, 'Patient in the record')).toContainText('Two people can have the same name.');
  await button(page, 'Put on this form').click();
  await expect(connected(page)).toBeVisible();
  await expect(page.getByRole('group', { name: 'Medicine 1' })).toContainText('Zinc oxide');

  // From then on it belongs to that chart.
  await page.goto(ehr.launch('ana'));
  await allow(page);
  await expect(sheet(page, 'Patient in the record')).toContainText('The form belongs to another chart');
  await expect(button(page, 'Put on this form')).toHaveCount(0);
});

test('from one patient of the record to the next: a sent form is over, an unfinished one is kept without questions', async ({ page, ehr }) => {
  const next = async (patient: string) => {
    await page.goto(ehr.launch(patient));
    await allow(page);
  };
  const who = sheet(page, 'Patient in the record');
  const reminder = page.getByText(/unfinished form|not saved/);
  await writeForAna(page, ehr, true);
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 1 order').click();
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  await button(page, 'Done').click();

  await next('ben');
  await expect(who).toContainText('Ben Cruz');
  await expect(who).not.toContainText(/Ana Santos|medicine|save/);
  await expect(button(page, 'Put on this form')).toHaveCount(0);
  await button(page, 'Start a new form').click();
  await expect(field(page, 'Patient name')).toHaveValue('Ben Cruz');
  await expect(page.getByRole('group', { name: 'Medicine 1' })).toHaveCount(0);

  // Opened and nothing written: over as well.
  await next('ana');
  await expect(who).not.toContainText('Ben Cruz');
  await button(page, 'Start a new form').click();
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill('Zinc oxide');
  await button(page, 'Save').click();
  await setPassphrase(page);
  await expect(page.getByText(/^Saved on this device\. Ana Santos/)).toBeVisible();
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 2').fill('Calamine');

  // Unfinished, and the app is locked by now.
  await next('ben');
  await expect(who).toContainText('The form for Ana Santos is not finished. A new form keeps it under Saved.');
  await shot(page, 'unfinished');
  await button(page, 'Start a new form').click();
  await expect(field(page, 'Patient name')).toHaveValue('Ben Cruz');
  await expect(reminder).toHaveCount(0);
  await button(page, 'Disconnect from the health record').click();
  await expect(reminder).toHaveCount(0);
  await button(page, 'Saved patients').click();
  await unlock(page);
  await expect(page.getByText('1 form not saved')).toBeVisible();
  await button(page, 'Show forms not saved').click();
  await page.getByRole('button', { name: /^Open the form for Ana Santos/ }).click();
  await expect(page.getByRole('group', { name: 'Medicine 2' })).toContainText('Calamine');
});

test('kinds of orders without permission are not sent', async ({ page, ehr }) => {
  ehr.grant = (scope) => scope.replace('patient/ServiceRequest.cs', 'patient/ServiceRequest.rs');
  await writeForAna(page, ehr, true);
  await addTest(page);
  await button(page, 'Send to the record').click();
  await expect(page.getByText(/did not give permission for this kind of order/)).toHaveCount(1);
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 1 order').click();
  await expect(sheet(page, 'Not all of it was sent')).toBeVisible();
  expect(ehr.orders.map((order) => order.resourceType)).toEqual(['MedicationRequest']);
});

test('an ended connection is said plainly and the form stays', async ({ page, ehr }) => {
  await writeForAna(page, ehr, true);
  ehr.endAccess();
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 1 order').click();
  await expect(sheet(page, 'Not all of it was sent')).toContainText('has ended. Connect again');
  await button(page, 'Done').click();
  await expect(connected(page)).toHaveCount(0);
  await expect(button(page, 'Send to the record')).toHaveCount(0);
  await expect(field(page, 'Generic name 1')).toHaveValue('Zinc oxide');
  expect(ehr.orders).toEqual([]);
  expect(await page.evaluate(() => sessionStorage.getItem('rx-smart-connection'))).toBeNull();
});

test('access that runs out by the clock ends by itself', async ({ page, ehr }) => {
  ehr.expiresIn = 4;
  await writeForAna(page, ehr);
  await expect(page.getByText(/^The connection to localhost:\d+ has ended\./)).toBeVisible();
  await expect(connected(page)).toHaveCount(0);
});

test('refused, forged and unusable sign-ins change nothing', async ({ page, ehr }) => {
  await connectFromAbout(page, ehr);
  await page.getByRole('link', { name: 'Deny' }).click();
  await expect(page.getByText(/^Access was not allowed on localhost:\d+/)).toBeVisible();
  // What was typed is still there for another try.
  await expect(field(page, 'FHIR server address')).toHaveValue(ehr.iss);
  await button(page, 'Continue').click();
  await page.getByRole('link', { name: 'Forge' }).click();
  await expect(page.getByText(/^This sign-in did not begin in this tab/)).toBeVisible();
  expect(new URL(page.url()).search).toBe('');

  ehr.smart = false;
  await connectFromAbout(page, ehr);
  await expect(page.getByText(/does not say how to sign in with SMART on FHIR/)).toBeVisible();
  await field(page, 'FHIR server address').fill('http://localhost/fhir');
  await button(page, 'Continue').click();
  await expect(page.getByText('Enter the full FHIR address, starting with https://')).toBeVisible();
  await field(page, 'FHIR server address').fill('https://localhost:65530/fhir');
  await button(page, 'Continue').click();
  await expect(page.getByText(/^localhost:65530 did not answer/)).toBeVisible();

  ehr.smart = true;
  ehr.patient = '';
  await field(page, 'FHIR server address').fill(ehr.iss);
  await button(page, 'Continue').click();
  await allow(page);
  await expect(page.getByText(/did not say which patient this is for/)).toBeVisible();
  await expect(connected(page)).toHaveCount(0);
});

test('a medicine written before connecting stays when the doctor says so', async ({ page, ehr }) => {
  await page.goto('/#rx');
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill('Zinc oxide');
  await connectFromAbout(page, ehr);
  await allow(page);
  await expect(sheet(page, 'Patient in the record')).toContainText('The form has 1 medicine and no patient yet.');
  await button(page, 'Put on this form').click();
  await page.evaluate(() => (location.hash = 'rx'));
  await expect(field(page, 'Patient name')).toHaveValue('Ana Santos');
  await expect(page.getByRole('group', { name: 'Medicine 1' })).toContainText('Zinc oxide');
});

/** Fails without a server: the policy stops it before anything leaves. */
const canReach = (page: Page, address: string) =>
  page.evaluate(
    (to) =>
      new Promise<boolean>((resolve) => {
        document.addEventListener('securitypolicyviolation', () => resolve(false), { once: true });
        fetch(to, { mode: 'no-cors' }).then(() => resolve(true), () => setTimeout(() => resolve(true), 500));
      }),
    address,
  );

test('once the record is known, the page can reach no other server', async ({ page, ehr, blocked }) => {
  blocked.expected = true;
  await writeForAna(page, ehr);
  expect(await canReach(page, `${ehr.iss}/metadata`)).toBe(true);
  expect(await canReach(page, 'https://127.0.0.1:65530/')).toBe(false);
  await page.reload();
  await expect(connected(page)).toBeVisible();
  expect(await canReach(page, 'https://127.0.0.1:65530/')).toBe(false);
});

test('a sign-in page of someone else is pointed out before going there', async ({ page, ehr }) => {
  ehr.signInAt = ehr.origin.replace('localhost', '127.0.0.1');
  await page.goto(ehr.launch('ana'));
  await button(page, 'Continue').click();
  await expect(page.getByText(/^You would sign in at 127\.0\.0\.1:\d+, but the patient and your orders would go through localhost:\d+\./)).toBeVisible();
  await shot(page, 'other-host');
  expect(ehr.authorized).toEqual([]);
  await button(page, 'Continue').click();
  await allow(page);
  await button(page, 'Put on this form').click();
  await expect(connected(page)).toBeVisible();

  ehr.tokenAt = ehr.origin;
  await page.goto(ehr.launch('ana'));
  await expect(page.getByText(/splits its sign-in over two addresses/)).toBeVisible();
  expect(ehr.authorized).toHaveLength(1);
});

test('an answer used twice, or made up, does nothing', async ({ page, ehr }) => {
  let answer = '';
  page.on('request', (request) => request.url().includes('/ehr.html?code=') && (answer = request.url()));
  await writeForAna(page, ehr);
  expect(answer).toContain('state=');
  await page.goto(answer);
  await expect(page.getByText(/^This sign-in did not begin in this tab/)).toBeVisible();
  await expect(connected(page)).toHaveCount(0);
  await page.goto('/ehr.html?iss=javascript:alert(1)&launch=1');
  await expect(page.getByText(/did not say enough to open Rx Builder/)).toBeVisible();
  await expect(field(page, 'Patient name')).toHaveValue('Ana Santos');
  expect(ehr.authorized).toHaveLength(1);
});

test('nothing of the sign-in is kept for offline use, in the history or in lasting storage', async ({ page, ehr, browserName }) => {
  // The offline worker is there first, so everything passes through it.
  await page.goto('/');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await writeForAna(page, ehr);
  const kept = await page.evaluate(async () => {
    const addresses: string[] = [];
    for (const name of await caches.keys()) for (const { url } of await (await caches.open(name)).keys()) addresses.push(url);
    return { addresses, local: JSON.stringify(localStorage), here: location.href };
  });
  // The WebKit that tests use lists nothing any more once another site was visited.
  if (browserName === 'chromium') expect(kept.addresses.length).toBeGreaterThan(10);
  expect(kept.addresses.filter((address) => /[?]|localhost:(?!4)\d+\/fhir/.test(address))).toEqual([]);
  expect(kept.local).not.toMatch(/secret-|verifier/);
  expect(new URL(kept.here).search).toBe('');
  expect(await page.evaluate(() => sessionStorage.getItem('rx-smart-trip'))).toBeNull();
});

test('after 15 minutes without use the connection is gone, also in a tab that is brought back', async ({ page, ehr }) => {
  await writeForAna(page, ehr);
  const access = () => page.evaluate(() => sessionStorage.getItem('rx-smart-connection'));
  expect(await access()).toContain('secret-');
  await page.goto('about:blank');
  await page.goBack();
  await expect(connected(page)).toBeVisible();
  // Closed and opened again later: nothing ran in between.
  await page.addInitScript(() => localStorage.setItem('rx-expo-used', String(Date.now() - 16 * 60_000)));
  await page.reload();
  await page.waitForURL(/\/#rx$/);
  await expect(connected(page)).toHaveCount(0);
  expect(await access()).toBeNull();
});

test('leaving the app alone while connected ends the connection', async ({ page, ehr }) => {
  await page.clock.install();
  await writeForAna(page, ehr);
  await button(page, 'Send to the record').click();
  await page.clock.fastForward(16 * 60_000);
  await expect(connected(page)).toHaveCount(0);
  await expect(sheet(page, 'Send to the record?')).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('rx-smart-connection'))).toBeNull();
  expect(ehr.bundles).toEqual([]);
});

test('two tabs with two patients never mix them up', async ({ page, ehr, context, others }) => {
  others.expected = true;
  await writeForAna(page, ehr);
  const second = await context.newPage();
  await second.goto(ehr.launch('ben'));
  await allow(second);
  await button(second, 'Start a new form').click();
  await expect(field(second, 'Patient name')).toHaveValue('Ben Cruz');

  // The first tab still shows Ana. Nothing is sent before the doctor has chosen, and then only for the right patient.
  await button(page, 'Send to the record').click();
  await expect(page.getByText(/^First choose which version of the form to keep/)).toBeVisible();
  await button(page, 'Use the other tab’s').click();
  await expect(field(page, 'Patient name')).toHaveValue('Ben Cruz');
  await expect(page.getByText(/where Ana Santos is open\. This form belongs to another chart/)).toBeVisible();
  expect(ehr.bundles).toEqual([]);
});

test('a page brought back with the Back button does not write over a newer form', async ({ page }) => {
  await page.goto('/#rx');
  await field(page, 'Patient name').fill('Ana Santos');
  await page.evaluate(() => {
    const kept = JSON.parse(localStorage.getItem('rx-expo-draft')!);
    localStorage.setItem('rx-expo-draft', JSON.stringify({ ...kept, changed: kept.changed + 1, rx: { ...kept.rx, patientName: 'Ben Cruz' } }));
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect(page.getByText(/^Another tab changed the unfinished prescription/)).toBeVisible();
  await field(page, 'Age').fill('46');
  expect(await page.evaluate(() => localStorage.getItem('rx-expo-draft'))).toContain('Ben Cruz');
});

test('pressing twice, a slow answer and a lost connection send once', async ({ page, ehr, context }) => {
  await writeForAna(page, ehr, true);
  ehr.slow = 1500;
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 1 order').dblclick();
  await expect(button(page, 'Sending…')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  expect(ehr.bundles).toHaveLength(1);
  await button(page, 'Done').click();

  ehr.slow = 0;
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 2').fill('Calamine');
  await context.setOffline(true);
  await button(page, 'Send to the record').click();
  await button(page, 'Confirm local prescriber').click();
  await button(page, 'Send 1 order').click();
  await expect(page.getByText(/^Not confirmed\..*did not answer/)).toBeVisible();
  await context.setOffline(false);
  await button(page, 'Try 1 order again').click();
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  expect(ehr.orders.map((order) => order.medicationCodeableConcept.text)).toEqual(['Zinc oxide', 'Calamine']);
});

test('a patient that cannot be read connects nothing', async ({ page, ehr }) => {
  ehr.patient = 'nobody';
  await connectFromAbout(page, ehr);
  await allow(page);
  await expect(page.getByText(/did not give the patient’s details/)).toBeVisible();
  await expect(connected(page)).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('rx-smart-connection'))).toBeNull();
});

test('signed chart requester replaces only the outgoing local details after explicit review', async ({ page, ehr }) => {
  ehr.identity = true;
  // The record's clock is half a minute ahead of this device's.
  ehr.claims = { iat: Math.floor(Date.now() / 1000) + 30 };
  await writeForAna(page, ehr, true);
  expect(ehr.authorized[0]!.get('scope')).toBe('launch openid fhirUser patient/Patient.r patient/MedicationRequest.cs patient/ServiceRequest.cs');
  await addTest(page);
  await button(page, 'Send to the record').click();
  await expect(sheet(page, 'Send to the record?')).toContainText('Alex Example · Sample Clinic');
  await expect(button(page, 'Send 2 orders')).toBeDisabled();
  await shot(page, 'requester');
  await button(page, 'Use signed-in requester').click();
  expect(ehr.bundles).toEqual([]);
  await button(page, 'Send 2 orders').click();
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  expect(ehr.orders.map(o => o.requester.reference)).toEqual(['PractitionerRole/r1', 'PractitionerRole/r1']);
  expect(JSON.stringify(ehr.orders)).not.toMatch(/Local Example|prescriber-signature|contained/);
});

for (const clinic of [false, true]) {
  test(`the clinic on the form ${clinic ? 'must be the one the record gives' : 'does not matter when the record gives none'}`, async ({ page, ehr }) => {
    ehr.identity = true;
    ehr.licence = '0012345';
    ehr.clinic = clinic;
    await writeForAna(page, ehr, true);
    await field(page, 'Prescriber name').fill('Alex Example');
    await field(page, 'PRC number').fill('0012345');
    await field(page, 'Clinic name').fill('Another Clinic');
    await button(page, 'Send to the record').click();
    const question = sheet(page, 'Send to the record?');
    await expect(question).toContainText(clinic ? 'Alex Example · Sample Clinic · PractitionerRole/r1 · PRC 0012345' : 'Alex Example · PractitionerRole/r1 · PRC 0012345');
    await expect(question).not.toContainText('Clinic unavailable');
    if (clinic) {
      await expect(button(page, 'Send 1 order')).toBeDisabled();
      await button(page, 'Use signed-in requester').click();
    } else await expect(button(page, 'Use signed-in requester')).toHaveCount(0);
    await button(page, 'Send 1 order').click();
    await expect(sheet(page, 'Sent to the record')).toBeVisible();
    expect(ehr.orders[0]!.requester).toEqual({ reference: 'PractitionerRole/r1' });
    expect(JSON.stringify(ehr.orders)).not.toContain('Another Clinic');
  });
}

for (const [whose, name, ptr, s2] of [['the signed-in doctor', 'Alex Example', '7654321', 'S2-88'], ['another doctor', 'Other Example', '7654321', '']] as const) {
  test(`the stated age and the missing numbers of the record go on a form of ${whose}`, async ({ page, ehr }) => {
    Object.assign(ehr, { identity: true, licence: '0012345', ptr: '1111111', s2: 'S2-88' });
    await page.goto('/#rx');
    await button(page, 'Add your details').click();
    await field(page, 'Prescriber name').fill(name);
    await field(page, 'PRC number').fill('0012345');
    await field(page, 'PTR number').fill(ptr);
    await page.goto(ehr.launch('leo'));
    await button(page, 'Continue').click();
    await allow(page);
    await expect(sheet(page, 'Patient in the record')).toContainText('Male · Age 52 · Birth date not recorded');
    await button(page, 'Put on this form').click();
    await expect(page.getByText(`The form is for Leo Cruz.${s2 && ' From the record: your clinic (Sample Clinic), S2 number.'}`, { exact: true })).toBeVisible();
    await expect(field(page, 'Age')).toHaveValue('52');
    await button(page, 'Edit prescriber').click();
    await expect(field(page, 'PTR number')).toHaveValue(ptr);
    await expect(field(page, 'S2 number')).toHaveValue(s2);
    if (!s2) return;
    await button(page, 'Undo').click();
    await expect(field(page, 'S2 number')).toHaveValue('');
  });
}

test('prefills blank work contact on an Rx form for the matching prescriber', async ({ page, ehr }, info) => {
  Object.assign(ehr, {
    identity: true,
    licence: '0012345',
    telecom: [
      { system: 'email', use: 'work', value: 'clinic@example.com' },
      { system: 'phone', use: 'work', value: '+63 2 555 0100' },
    ],
  });
  await page.goto('/#rx');
  await button(page, 'Add your details').click();
  await field(page, 'Prescriber name').fill('Alex Example');
  await field(page, 'PRC number').fill('0012345');
  await field(page, 'Email').fill('typed@example.com');

  await page.goto(ehr.launch('leo'));
  await button(page, 'Continue').click();
  await allow(page);
  await button(page, 'Put on this form').click();
  await expect(page.getByText(/From the record: your clinic .* work phone/)).toBeVisible();
  await button(page, 'Edit prescriber').click();
  await expect(field(page, 'Email')).toHaveValue('typed@example.com');
  await expect(field(page, 'Phone')).toHaveValue('+63 2 555 0100');
  await field(page, 'Phone').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('rx-builder-work-contact.png') });
  await button(page, 'Undo').click();
  await expect(field(page, 'Phone')).toHaveValue('');
  await expect(field(page, 'Email')).toHaveValue('typed@example.com');
  expect(ehr.bundles).toHaveLength(0);
});

for (const typed of ['', '57']) {
  test(`a year of birth gives an approximate age, ${typed ? 'and one that was typed stays' : 'and says so'}`, async ({ page, ehr }) => {
    const year = new Date().getFullYear() - 58;
    await page.goto('/#rx');
    if (typed) {
      await field(page, 'Patient name').fill('Mia Cruz');
      await field(page, 'Age').fill(typed);
    }
    await page.goto(ehr.launch('mia'));
    await button(page, 'Continue').click();
    await allow(page);
    await expect(sheet(page, 'Patient in the record')).toContainText(`Female · Born ${year}, about 58`);
    await button(page, 'Put on this form').click();
    await expect(page.getByText(`The form is for Mia Cruz.${typed ? '' : ' The age, about 58, comes from the year of birth alone.'}`, { exact: true })).toBeVisible();
    await expect(field(page, 'Age')).toHaveValue(typed || '58');
    await button(page, 'Custom medicine, not in the list').click();
    await field(page, 'Generic name 1').fill('Zinc oxide');
    await button(page, 'Add your details').click();
    await field(page, 'Prescriber name').fill('Local Example');
    await button(page, 'Send to the record').click();
    await expect(sheet(page, 'Send to the record?')).toContainText(`Born ${year}, about 58`);
    await button(page, 'Confirm local prescriber').click();
    await button(page, 'Send 1 order').click();
    await expect(sheet(page, 'Sent to the record')).toBeVisible();
    // Without the random numbers of the orders, which can hold the same digits.
    const sent = JSON.stringify(ehr.bundles).replace(/[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/g, '');
    expect(sent).not.toMatch(new RegExp(`birthDate|stated-age|${year}`));
  });
}

test('another clinic chosen in the record replaces the one it gave before, after a tap', async ({ page, ehr }) => {
  Object.assign(ehr, { identity: true, licence: '0012345', at: 'North' });
  await page.goto('/#rx');
  await button(page, 'Add your details').click();
  await field(page, 'Prescriber name').fill('Alex Example');
  await field(page, 'PRC number').fill('0012345');
  await page.goto(ehr.launch('ana'));
  await button(page, 'Continue').click();
  await allow(page);
  await button(page, 'Put on this form').click();
  await expect(page.getByText('From the record: your specialty, clinic (North Clinic), clinic address.')).toBeVisible();
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill('Zinc oxide');

  ehr.at = 'South';
  await page.goto(ehr.launch('ana'));
  await allow(page);
  await expect(sheet(page, 'Patient in the record')).toContainText('Its clinic is North Clinic, and in the record you now chose South Clinic.');
  await button(page, 'Put on this form').click();
  await button(page, 'Edit prescriber').click();
  await expect(field(page, 'Specialty')).toHaveValue('Cardiology, Internal Medicine');
  await expect(field(page, 'Clinic name')).toHaveValue('South Clinic');
  await expect(field(page, 'Clinic address')).toHaveValue('1 South Road');
  await expect(page.getByRole('group', { name: 'Medicine 1' })).toContainText('Zinc oxide');
  await button(page, 'Send to the record').click();
  await expect(sheet(page, 'Send to the record?')).toContainText('Alex Example · South Clinic · PractitionerRole/role-South · PRC 0012345');
  await expect(button(page, 'Use signed-in requester')).toHaveCount(0);
  await button(page, 'Send 1 order').click();
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  expect(ehr.orders[0]!.requester).toEqual({ reference: 'PractitionerRole/role-South' });
});

test('a clinician whom the record gives no name is confirmed before sending', async ({ page, ehr }) => {
  ehr.identity = true;
  ehr.nameless = true;
  await writeForAna(page, ehr, true);
  await button(page, 'Send to the record').click();
  await expect(sheet(page, 'Send to the record?')).toContainText('Name unavailable · Sample Clinic');
  await expect(button(page, 'Send 1 order')).toBeDisabled();
  await button(page, 'Use signed-in requester').click();
  await button(page, 'Send 1 order').click();
  await expect(sheet(page, 'Sent to the record')).toBeVisible();
  expect(ehr.orders[0]!.requester).toEqual({ reference: 'PractitionerRole/r1' });
});

for (const [label, claims] of Object.entries({ signature: {}, issuer: { iss: 'https://other.example' }, nonce: { nonce: 'other' }, expired: { exp: 1 }, audience: { aud: 'other' }, missing: { fhirUser: null }, foreign: { fhirUser: 'https://other.example/Practitioner/p1' }, denied: {} })) {
  test('rejects clinician identity: ' + label, async ({ page, ehr }) => {
    ehr.identity = true;
    ehr.claims = claims;
    ehr.badSignature = label === 'signature';
    if (label === 'denied') ehr.grant = s => s.replace('fhirUser', '');
    await page.goto(ehr.launch('ana'));
    await button(page, 'Continue').click();
    await allow(page);
    await expect(page.getByText(/Could not verify the signed-in clinician|Clinician access was denied/)).toBeVisible();
    await expect(connected(page)).toHaveCount(0);
    expect(ehr.bundles).toEqual([]);
  });
}

test.describe('a record that takes vaccines, devices, notes and the day to come back', () => {
  async function writeAll(page: Page) {
    const custom = button(page, 'Custom medicine, not in the list');
    await field(page, 'Quantity 1').fill('21');
    await field(page, 'Sig 1').fill('1 tablet three times a day for 7 days');
    await custom.click();
    await field(page, 'Generic name 2').fill('Hepatitis B vaccine');
    await custom.click();
    await field(page, 'Generic name 3').fill('Glucose test strips');
    await field(page, 'Quantity 3').fill('50 strips');
    await field(page, 'Additional notes').fill('Drink water – “plenty”. Follow up 2030-01-12.');
    await page.getByRole('button', { name: 'Set follow-up to 12 Jan 2030' }).click();
  }

  test('gets each as what it is, and only once', async ({ page, ehr }) => {
    ehr.offers = ['DeviceRequest', 'DocumentReference'];
    await writeForAna(page, ehr, true);
    // The year is far ahead only so that the test keeps, and the form is dated near it.
    await field(page, 'Date').fill('2029-12-29');
    await writeAll(page);
    expect(ehr.authorized[0]!.get('scope')).toMatch(/ patient\/DeviceRequest\.cs patient\/DocumentReference\.cs$/);
    await button(page, 'Send to the record').click();
    const question = sheet(page, 'Send to the record?');
    for (const text of ['Vaccine: Hepatitis B vaccine', 'Device: Glucose test strips', 'Prescription notes', 'Drink water – “plenty”.', '12 Jan 2030', 'Vaccine code (CVX): 45', 'Also as data: 1 tablet, 3 times a day, for 7 days']) await expect(question).toContainText(text);
    await shot(page, 'kinds');
    await button(page, 'Confirm local prescriber').click();
    await button(page, 'Send 5 items').click();
    await expect(sheet(page, 'Sent to the record')).toBeVisible();
    expect(ehr.orders.map(({ resourceType }) => resourceType)).toEqual(['MedicationRequest', 'MedicationRequest', 'DeviceRequest', 'DocumentReference', 'ServiceRequest']);
    expect(ehr.orders[4]!.occurrenceDateTime).toBe('2030-01-12');
    expect(Buffer.from(ehr.orders[3]!.content[0].attachment.data, 'base64').toString()).toBe('Drink water – “plenty”. Follow up 2030-01-12.');
    await button(page, 'Done').click();
    // Opened again, nothing here knows that it was sent. The record does.
    await page.goto(ehr.launch('ana'));
    await allow(page);
    await button(page, 'Send to the record').click();
    await button(page, 'Confirm local prescriber').click();
    await button(page, 'Send 5 items').click();
    await expect(page.getByText(/^Already in /)).toHaveCount(5);
    expect(ehr.orders).toHaveLength(5);
  });

  for (const status of [503, 403])
    test(`gets nothing a second time in the older form while it answers ${status} instead of saying what it takes`, async ({ page, ehr }) => {
      ehr.offers = ['DeviceRequest', 'DocumentReference'];
      await writeForAna(page, ehr, true);
      await field(page, 'Date').fill('2029-12-29');
      await writeAll(page);
      await button(page, 'Send to the record').click();
      await button(page, 'Confirm local prescriber').click();
      await button(page, 'Send 5 items').click();
      await expect(sheet(page, 'Sent to the record')).toBeVisible();
      await button(page, 'Done').click();
      ehr.silentAboutItself = status;
      await page.goto(ehr.launch('ana'));
      await allow(page);
      await button(page, 'Send to the record').click();
      await button(page, 'Confirm local prescriber').click();
      await button(page, 'Send 3 orders').click();
      await expect(page.getByText(/did not say which orders it takes\. Connect again\./)).toHaveCount(3);
      expect(ehr.orders).toHaveLength(5);
    });

  test('says so in both places, or gets the older form', async ({ page, ehr }) => {
    ehr.offers = ['DeviceRequest', 'DocumentReference'];
    ehr.says = [];
    await writeForAna(page, ehr, true);
    await field(page, 'Date').fill('2029-12-29');
    await writeAll(page);
    await button(page, 'Send to the record').click();
    await button(page, 'Confirm local prescriber').click();
    await button(page, 'Send 3 orders').click();
    await expect(sheet(page, 'Sent to the record')).toBeVisible();
    expect(ehr.orders.map(({ resourceType }) => resourceType)).toEqual(['MedicationRequest', 'MedicationRequest', 'MedicationRequest']);
    expect(ehr.orders.every(({ category, note }) => !category && note[0].text.startsWith('Drink water'))).toBe(true);
    expect(JSON.stringify(ehr.orders)).not.toMatch(/follow-up|timing/);
  });
});
