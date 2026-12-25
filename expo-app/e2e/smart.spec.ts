import { expect, test as base, type Page } from '@playwright/test';

import { SmartServer } from './smartServer';

const test = base.extend<{ ehr: SmartServer }>({
  ignoreHTTPSErrors: true,
  ehr: [
    async ({ page, context, baseURL }, use) => {
      const problems: string[] = [];
      const ehr = await new SmartServer(baseURL!).start();
      context.on('page', (other) => other !== page && problems.push('A window was opened.'));
      page.on('pageerror', (error) => problems.push(String(error)));
      page.on('console', (message) => {
        const text = message.text();
        if (/secret-|Santos|Cruz/.test(text)) problems.push(`Logged: ${text}`);
        if (/Content.Security.Policy/i.test(text)) problems.push(text);
        else if (message.type() === 'error' && !/ERR_|Failed to load resource|access.control|Load failed/i.test(text)) problems.push(text);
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
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-smart-${name}.png` });
const connected = (page: Page) => page.getByText(/^Connected to localhost:\d+, for Ana Santos\.$/);

async function connectFromAbout(page: Page, ehr: SmartServer) {
  await page.goto('/#about');
  await button(page, 'Connect to a health record').click();
  await field(page, 'FHIR server address').fill(ehr.iss);
  await button(page, 'Continue').click();
}
const allow = (page: Page) => page.getByRole('link', { name: 'Allow' }).click();

/** Opened from the record of Ana, with one medicine and one lab test on her form. */
async function writeForAna(page: Page, ehr: SmartServer) {
  await page.goto(ehr.launch('ana'));
  await button(page, 'Continue').click();
  await allow(page);
  await button(page, 'Put on this form').click();
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill('Zinc oxide');
}
async function addTest(page: Page) {
  await page.evaluate(() => (location.hash = 'labs'));
  const box = page.getByRole('searchbox', { name: 'Add lab tests' });
  await box.fill('cbc');
  await box.press('Enter');
}

test('the usual page cannot reach a record server, and nothing is asked of anyone', async ({ page, ehr }) => {
  const policy = async (path: string) => (await page.request.get(path)).headers()['content-security-policy']!;
  expect(await policy('/')).toContain("connect-src 'self' https://tx.fhirlab.net;");
  expect(await policy('/index.html')).toContain("connect-src 'self' https://tx.fhirlab.net;");
  expect(await policy('/ehr.html')).toBe((await policy('/')).replace('https://tx.fhirlab.net;', 'https:;'));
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
  await expect(who).toContainText('The form is for Ana Santos');
  await expect(button(page, 'Put on this form')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(field(page, 'Patient name')).toHaveValue('Ana Santos');
  await expect(page.getByText(/This form is not for Ben Cruz/)).toBeVisible();
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill('Zinc oxide');
  await button(page, 'Send to the record').click();
  await expect(page.getByText(/^Not sent\. This form is not for Ben Cruz/)).toBeVisible();
  await button(page, 'Use this patient, Ben Cruz').click();
  await button(page, 'Start a new form').click();
  await expect(field(page, 'Patient name')).toHaveValue('Ben Cruz');
  await expect(field(page, 'Generic name 1')).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(field(page, 'Patient name')).toHaveValue('Ana Santos');
  await expect(field(page, 'Generic name 1')).toHaveValue('Zinc oxide');
  expect(ehr.bundles).toEqual([]);
});

test('sends after one question, says what became of each order and never writes one twice', async ({ page, ehr }) => {
  await writeForAna(page, ehr);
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
  await button(page, 'Send 2 orders').click();
  const result = sheet(page, 'Not all of it was sent');
  await expect(result.getByText('Sent.', { exact: true })).toHaveCount(1);
  await expect(result).toContainText('Not sent. This clinic takes no such orders.');
  await shot(page, 'result');
  ehr.refuseType = '';
  await button(page, 'Try 1 order again').click();
  await expect(sheet(page, 'Sent to the record')).toContainText('All of it is in');
  await button(page, 'Close').click();
  expect(ehr.orders.map((order) => order.resourceType)).toEqual(['MedicationRequest', 'ServiceRequest']);
  expect(ehr.orders[0]).toMatchObject({ subject: { reference: 'Patient/ana' }, encounter: { reference: 'Encounter/visit-1' }, medicationCodeableConcept: { text: 'Zinc oxide' } });

  // Pressed again: nothing is left to send. After a reload the record itself recognises the orders.
  await button(page, 'Send to the record').click();
  await expect(page.getByText('Sent before.')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^Send \d/ })).toHaveCount(0);
  await page.reload();
  await button(page, 'Send to the record').click();
  await button(page, 'Send 2 orders').click();
  await expect(page.getByText(/^Already in localhost:\d+, not written again/)).toHaveCount(2);
  expect(ehr.orders).toHaveLength(2);
});

test('when the answer is lost, trying again writes nothing twice', async ({ page, ehr }) => {
  await writeForAna(page, ehr);
  ehr.loseAnswer = true;
  await button(page, 'Send to the record').click();
  await button(page, 'Send 1 order').click();
  await expect(page.getByText(/^Not confirmed\./)).toBeVisible();
  ehr.loseAnswer = false;
  await button(page, 'Try 1 order again').click();
  await expect(page.getByText(/^Already in localhost:\d+, not written again/)).toBeVisible();
  expect(ehr.orders).toHaveLength(1);
});

test('kinds of orders without permission are not sent', async ({ page, ehr }) => {
  ehr.grant = (scope) => scope.replace('patient/ServiceRequest.cs', 'patient/ServiceRequest.rs');
  await writeForAna(page, ehr);
  await addTest(page);
  await button(page, 'Send to the record').click();
  await expect(page.getByText(/did not give permission for this kind of order/)).toHaveCount(1);
  await button(page, 'Send 1 order').click();
  await expect(sheet(page, 'Not all of it was sent')).toBeVisible();
  expect(ehr.orders.map((order) => order.resourceType)).toEqual(['MedicationRequest']);
});

test('an ended connection is said plainly and the form stays', async ({ page, ehr }) => {
  await writeForAna(page, ehr);
  ehr.endAccess();
  await button(page, 'Send to the record').click();
  await button(page, 'Send 1 order').click();
  await expect(sheet(page, 'Not all of it was sent')).toContainText('has ended. Connect again');
  await button(page, 'Close').click();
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
  await field(page, 'FHIR server address').fill('https://localhost:9/fhir');
  await button(page, 'Continue').click();
  await expect(page.getByText(/^localhost:9 did not answer/)).toBeVisible();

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
  await expect(field(page, 'Generic name 1')).toHaveValue('Zinc oxide');
});
