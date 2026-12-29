import { expect, test, type Page } from '@playwright/test';

import { setPassphrase } from './passphrase';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const card = (page: Page, name: string) => page.getByRole('group', { name, exact: true });
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-kinds-${name}.png`, animations: 'disabled' });

test.beforeEach(async ({ context, page }) => {
  await context.route('https://tx.fhirlab.net/**', (route) => route.fulfill({ json: { resourceType: 'CodeSystem', version: '2026.12.10.0810', count: 65476 }, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.goto('/#rx');
});

async function custom(page: Page, name: string) {
  await button(page, 'Custom medicine, not in the list').click();
  await page.getByLabel(/^Generic name \d+$/).last().fill(name);
}

test('vaccines and devices are known without a question', async ({ page }) => {
  for (const name of ['Paracetamol', 'hepa B', 'Accu-Chek', 'Ascorbic acid']) await custom(page, name);
  await expect(card(page, 'Medicine 1')).toBeVisible();
  await expect(card(page, 'Vaccine 2').getByText('Vaccine', { exact: true }).first()).toBeVisible();
  await expect(card(page, 'Device 3').getByText('Device', { exact: true }).first()).toBeVisible();
  await expect(card(page, 'Medicine 4')).toBeVisible();
  await expect(page.getByRole('button', { name: /is a (vaccine|medicine|device)$/ })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: /^(Medicine|Vaccine|Device)$/ })).toHaveCount(0);
  await shot(page, 'cards');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('directions with other words in them are confirmed with one tap', async ({ page }) => {
  await custom(page, 'Paracetamol');
  const sig = field(page, 'Sig 1');
  const words = '1 tablet, 3 times a day, for 7 days';
  const ask = button(page, `Do you mean: ${words}?`);
  const said = button(page, `Confirmed: ${words}. Take back`);
  await sig.fill('1 tablet three times a day for 7 days');
  await page.waitForTimeout(1500);
  // Read without a doubt, so there is nothing to ask.
  await expect(page.getByRole('button', { name: /^Do you mean/ })).toHaveCount(0);

  await sig.fill('1 tablet three times a day for 7 days, drink lots of water');
  await expect(ask).toBeVisible();
  await shot(page, 'directions-asked');
  await ask.click();
  await expect(said).toBeVisible();
  await expect(sig).toHaveValue('1 tablet three times a day for 7 days, drink lots of water');
  await shot(page, 'directions-confirmed');
  await page.reload();
  await expect(said).toBeVisible();
  await said.click();
  await expect(said).toHaveCount(0);

  // Other words, another question.
  await sig.fill('1 tablet twice a day, drink lots of water');
  await button(page, 'Do you mean: 1 tablet, twice a day?').click();
  await sig.fill('1 tablet twice a day, drink lots of waterr');
  await expect(page.getByRole('button', { name: /^Confirmed/ })).toHaveCount(0);
  // A device has no dose.
  await custom(page, 'Glucometer');
  await field(page, 'Sig 2').fill('1 tablet twice a day, drink lots of water');
  await page.waitForTimeout(1500);
  await expect(card(page, 'Device 2').getByRole('button', { name: /^Do you mean/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a follow-up day in the notes is offered, never set by itself, and is saved', async ({ page }) => {
  await field(page, 'Patient name').fill('Ana Santos');
  await field(page, 'Date').fill('2029-12-29');
  await custom(page, 'Hepatitis B vaccine');
  await field(page, 'Additional notes').fill('Follow up after 2 weeks');
  const day = field(page, 'Follow-up');
  const offer = button(page, 'Set follow-up to 12 Jan 2030');
  await expect(offer).toBeVisible();
  await expect(day).toHaveValue('');
  // Safari would write today into it.
  await expect(day).toHaveCSS('color', 'rgba(0, 0, 0, 0)');
  await day.scrollIntoViewIfNeeded();
  await shot(page, 'follow-up-empty');
  await offer.click();
  await expect(day).toHaveValue('2030-01-12');
  await expect(day).not.toHaveCSS('color', 'rgba(0, 0, 0, 0)');
  await expect(offer).toHaveCount(0);
  await day.scrollIntoViewIfNeeded();
  await shot(page, 'follow-up');
  await day.fill('2029-12-01');
  await expect(page.getByText('This is not after the date of the form.')).toBeVisible();
  await button(page, 'Clear the follow-up date').click();
  await expect(day).toHaveValue('');
  await offer.click();

  await page.reload();
  await expect(field(page, 'Follow-up')).toHaveValue('2030-01-12');
  await expect(card(page, 'Vaccine 1')).toBeVisible();
  await button(page, 'Save').click();
  await setPassphrase(page);
  await expect(page.getByText('Saved on this device. Ana Santos, 1 vaccine.')).toBeVisible();
  await page.evaluate(() => (location.hash = 'saved'));
  await expect(page.getByText('Follow-up 12 Jan 2030')).toBeVisible();
  await expect(page.getByText('Vaccine: Hepatitis B vaccine')).toBeVisible();
  await shot(page, 'saved');
});
