/** Lab requests: writing, preparation, packages, browsing, the printed page, saving. Made-up people only. */
import { expect, test as base, type Page } from '@playwright/test';

import { setPassphrase } from './passphrase';

const SAMPLE = ['CBC with platelet count', 'Complete Lipid profile', 'HbA1c', 'Fasting Blood Sugar (Optional)', 'BUN', 'Serum Uric acid', 'Serum Creatinine', 'ALT', 'AST',
  'Alkaline Phosphatase', 'Serum Electrolytes (Na,K)', 'Total Calcium', 'TSH', 'Complete Urinalysis'];

const test = base.extend<{ watched: string[] }>({
  watched: [
    async ({ page, context }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error' && !/ERR_|Failed to load resource|access.control|Load failed/i.test(message.text())) problems.push(message.text());
      });
      await context.route('https://tx.fhirlab.net/**', (route) => route.fulfill({ status: 503, body: '' }));
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const isPhone = (page: Page) => page.viewportSize()!.width < 840;
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-labs-${name}.png` });
const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) });
const field = (page: Page) => page.getByRole('combobox', { name: 'Add a test' });
const lines = (page: Page) => page.getByRole('list', { name: 'Tests on the request' }).getByRole('listitem');

async function open(page: Page) {
  await page.goto('/');
  await tab(page, 'Labs').click();
  await expect(field(page)).toBeVisible();
}
async function addAll(page: Page) {
  await field(page).fill(SAMPLE.join(', ').replace('(Optional)', '(optional)'));
  await field(page).press('Enter');
  await expect(lines(page)).toHaveCount(14);
}

test('writes the usual check-up from one typed list', async ({ page }) => {
  await open(page);
  await shot(page, 'empty');
  await addAll(page);
  await expect(field(page)).toBeFocused();
  await expect(tab(page, 'Labs')).toHaveAccessibleName('Labs, 14 tests');
  await expect(lines(page).nth(3)).toContainText('FBS (Optional)');
  await expect(lines(page).nth(3)).toContainText('Fast 8–12 hours');
  await expect(page.getByText('Matches the Basic Health Package')).toBeVisible();
  await shot(page, 'sample');
  await page.getByRole('button', { name: 'CBC w/ plt, details' }).click();
  await expect(page.getByText('LOINC 58410-2 · CBC panel - Blood by Automated count')).toBeVisible();
  await expect(page.getByRole('link', { name: /guideline|package/i })).toHaveCount(0);
  await shot(page, 'details');
  await page.getByRole('button', { name: 'Add the rest of the Basic Health Package' }).click();
  await expect(lines(page)).toHaveCount(17);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(lines(page)).toHaveCount(14);
});

test('finds a test by its short name, and takes one that is not known', async ({ page }) => {
  await open(page);
  await field(page).fill('sgpt');
  await expect(page.getByRole('option').first()).toContainText('ALT');
  await shot(page, 'matches');
  await field(page).press('Enter');
  await expect(lines(page)).toHaveCount(1);
  await field(page).fill('Unlisted special test');
  await expect(page.getByText('No matches. Press Enter to add it as typed.')).toBeVisible();
  await field(page).press('Enter');
  await expect(lines(page).nth(1)).toContainText('Unlisted special test');
  await field(page).fill('alt');
  await field(page).press('Enter');
  await expect(page.getByText('ALT is already on the request.')).toBeVisible();
  await page.getByRole('button', { name: 'Unlisted special test, details' }).click();
  await expect(page.getByText('No LOINC code. The request carries the name only.')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Unlisted special test, optional' }).click();
  await expect(lines(page).nth(1)).toContainText('(Optional)');
  await page.getByRole('button', { name: 'Move Unlisted special test up' }).click();
  await expect(lines(page).first()).toContainText('Unlisted special test');
  await page.getByRole('button', { name: 'Remove Unlisted special test' }).click();
  await expect(lines(page)).toHaveCount(1);
});

test('ticks tests and adds a package from the list', async ({ page }) => {
  await open(page);
  if (isPhone(page)) await page.getByRole('button', { name: 'Browse tests and packages' }).click();
  const category = (name: string) => page.getByRole('radio', { name: new RegExp(`^${name}`) });
  const tile = (name: string) => page.getByRole('checkbox', { name, exact: true });
  await expect(category('Most requested')).toBeChecked();
  await shot(page, 'browse');
  // No test is offered twice.
  const names = await page.getByRole('checkbox').evaluateAll((all) => all.map((el) => el.getAttribute('aria-label')));
  expect(new Set(names).size).toBe(names.length);

  await tile('ESR').click();
  await expect(tile('ESR')).toBeChecked();
  await expect(category('Blood count')).toHaveAccessibleName(/, 1 on the request$/);
  await category('Blood count').click();
  await expect(tile('ESR')).toBeChecked();
  await shot(page, 'browse-category');

  await category('Packages').click();
  const renal = page.getByRole('group', { name: 'Renal Health Care' });
  await renal.getByRole('button', { name: 'Add the Renal Health Care' }).click();
  await expect(renal).toContainText(/All \d+ on the request/);
  await shot(page, 'browse-packages');
  await renal.getByRole('button', { name: 'Remove the Renal Health Care' }).click();
  await expect(renal).not.toContainText('on the request');
  await page.getByRole('searchbox', { name: 'Search tests' }).fill('renal');
  await renal.getByRole('button', { name: 'Add the Renal Health Care' }).click();
  await shot(page, 'browse-search');
  if (isPhone(page)) {
    await expect(page.getByText(/^\d+ on the request$/)).toBeVisible();
    await page.getByRole('button', { name: 'Done' }).click();
  }
  await expect(lines(page).first()).toContainText('ESR');
  await expect(lines(page).filter({ hasText: 'Cystatin' })).toHaveCount(0);
  expect(await lines(page).count()).toBeGreaterThan(8);
});

test('Undo of a removal keeps what was asked for since', async ({ page }) => {
  await open(page);
  await field(page).fill('CBC, UA');
  await field(page).press('Enter');
  await expect(lines(page)).toHaveCount(2);
  await lines(page).nth(0).getByRole('button', { name: /^Remove/ }).click();
  if (isPhone(page)) await page.getByRole('button', { name: 'Browse tests and packages' }).click();
  await page.getByRole('checkbox', { name: 'HbA1c', exact: true }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  if (isPhone(page)) await page.getByRole('button', { name: 'Done' }).click();
  await expect(lines(page)).toHaveCount(3);
  await expect(lines(page).nth(0)).toContainText('CBC');
  await expect(lines(page).nth(1)).toContainText('UA');
  await expect(lines(page).nth(2)).toContainText('HbA1c');
});

test('removing a package leaves what was there before it', async ({ page }) => {
  await open(page);
  if (isPhone(page)) await page.getByRole('button', { name: 'Browse tests and packages' }).click();
  await page.getByRole('radio', { name: /^Packages/ }).click();
  const pack = (name: string) => page.getByRole('group', { name, exact: true });
  await pack('Prenatal Package').getByRole('button', { name: /^Add/ }).click();
  await expect(pack('Prenatal Package')).toContainText(/All \d+ on the request/);
  await pack('Renal Health Care').getByRole('button', { name: /^Add/ }).click();
  await pack('Renal Health Care').getByRole('button', { name: /^Remove/ }).click();
  await expect(page.getByText(/^Removed \d+ tests of the Renal Health Care\. Still asked for: .*CBC/)).toBeVisible();
  await expect(pack('Prenatal Package')).toContainText(/All \d+ on the request/);
  // The other way round, the first one leaves what the second still needs.
  await pack('Renal Health Care').getByRole('button', { name: /^Add/ }).click();
  await pack('Prenatal Package').getByRole('button', { name: /^Remove/ }).click();
  await expect(pack('Renal Health Care')).toContainText(/All \d+ on the request/);
});

test('names that differ only at the end are shown whole', async ({ page }) => {
  await open(page);
  if (isPhone(page)) await page.getByRole('button', { name: 'Browse tests and packages' }).click();
  await page.getByRole('searchbox', { name: 'Search tests' }).fill('mtb pcr');
  const tile = page.getByRole('checkbox', { name: /MTB PCR.*Pleural/i });
  await expect(tile).toBeVisible();
  const cut = await page.getByRole('checkbox', { name: /MTB PCR/i }).evaluateAll((all) =>
    all.some((box) => [...box.parentElement!.querySelectorAll('*')].some((el) => /MTB PCR/i.test(el.textContent!) && getComputedStyle(el).webkitLineClamp !== 'none')),
  );
  expect(cut).toBe(false);
});

test('shows which tests another line already covers', async ({ page }) => {
  await open(page);
  await field(page).fill('lipid profile');
  await field(page).press('Enter');
  await expect(lines(page)).toHaveCount(1);
  if (isPhone(page)) await page.getByRole('button', { name: 'Browse tests and packages' }).click();
  await page.getByRole('searchbox', { name: 'Search tests' }).fill('hdl');
  await expect(page.getByRole('checkbox', { name: /included in/ }).first()).toBeVisible();
});

test('prints the tests on a page of their own, with the preparation only when asked', async ({ page }) => {
  await open(page);
  await page.getByLabel('Patient name').fill('Maria Santos');
  await addAll(page);
  await page.getByRole('button', { name: 'View page' }).click();
  await expect(page.getByRole('group', { name: 'Lab request page' })).toBeVisible();
  await shot(page, 'page');
  await page.getByRole('button', { name: 'Back to the form' }).click();
  await page.getByRole('checkbox', { name: /Print the instructions/ }).click();
  await page.getByRole('button', { name: 'View page' }).click();
  await expect(page.getByRole('group', { name: 'Lab request page' }).first()).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-labs-page-prepared.png`, fullPage: true });
});

test('writes full names when shorthand is off, and remembers the doctor\'s own instructions', async ({ page }) => {
  await open(page);
  await field(page).fill('fasting blood sugar, Serum Uric acid');
  await field(page).press('Enter');
  await expect(lines(page).first()).toContainText('FBS');
  await page.getByRole('checkbox', { name: /^Shorthand/ }).click();
  await expect(lines(page).first()).toContainText('Fasting Blood Sugar');
  await page.getByRole('checkbox', { name: /^Shorthand/ }).click();
  await page.getByRole('button', { name: 'FBS, details' }).click();
  await page.getByLabel('Instructions for FBS').fill('NPO from 10 PM, water allowed.');
  await page.getByRole('button', { name: 'Use these instructions for every FBS' }).click();
  await expect(page.getByText('Your own instructions, on this device.')).toBeVisible();
  await shot(page, 'instructions');
  await page.reload();
  await expect(lines(page).first()).toContainText('NPO from 10 PM');
  await page.getByRole('button', { name: 'Remove FBS' }).click();
  await field(page).fill('fbs');
  await field(page).press('Enter');
  await expect(lines(page).nth(1)).toContainText('NPO from 10 PM');
  await page.getByRole('button', { name: 'FBS, details' }).click();
  await page.getByRole('button', { name: 'Back to the usual instructions for FBS' }).click();
  await expect(lines(page).nth(1)).toContainText('Fast 8–12 hours');
});

test('offers what is asked for most in one tap', async ({ page }) => {
  await open(page);
  const most = page.getByRole('checkbox', { name: 'HbA1c', exact: true });
  await most.click();
  await expect(lines(page)).toHaveCount(1);
  if (isPhone(page)) {
    // What is on the request is not offered again.
    await expect(most).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
  } else {
    await expect(most).toBeChecked();
    await most.click();
  }
  await expect(page.getByRole('list', { name: 'Tests on the request' })).toHaveCount(0);
});

test('shares the patient with the prescription and is saved with it', async ({ page }) => {
  await open(page);
  await page.getByLabel('Patient name').fill('Maria Santos');
  await field(page).fill('CBC, TSH');
  await field(page).press('Enter');
  await tab(page, 'Rx').click();
  await expect(page.getByLabel('Patient name')).toHaveValue('Maria Santos');
  await tab(page, 'Labs').click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await setPassphrase(page);
  await expect(page.getByText('Saved on this device. Maria Santos, 2 lab tests.')).toBeVisible();
  await page.getByRole('button', { name: 'Saved patients', exact: true }).click();
  await expect(page.getByText('Request for CBC, TSH')).toBeVisible();
  await shot(page, 'saved');
  await page.getByRole('button', { name: /^Open Maria Santos/ }).click();
  await expect(lines(page)).toHaveCount(2);
});
