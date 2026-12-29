/** Lab requests: writing, preparation, packages, browsing, the printed page, saving. Made-up people only. */
import { expect, test as base, type Page } from '@playwright/test';

import { setPassphrase } from './passphrase';

const SAMPLE = ['CBC with platelet count', 'Complete Lipid profile', 'HbA1c', 'Fasting Blood Sugar (Optional)', 'BUN', 'Serum Uric acid', 'Serum Creatinine', 'ALT', 'AST',
  'Alkaline Phosphatase', 'Serum Electrolytes (Na,K)', 'Total Calcium', 'TSH', 'Complete Urinalysis'];

const test = base.extend<{ watched: string[] }>({
  watched: [
    async ({ page, context }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => !/ResizeObserver loop/.test(String(error)) && problems.push(String(error)));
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

/** To the other side of the document. Wide screens show both. */
const turn = async (page: Page, side: 'Tests' | 'Request') => {
  if (isPhone(page)) await page.getByRole('tab', { name: new RegExp(`^${side}`) }).click();
};

async function open(page: Page) {
  await page.goto('/');
  await tab(page, 'Labs').click();
  await turn(page, 'Request');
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
  await expect(page.getByRole('option', { name: 'Add “Unlisted special test” as typed' })).toBeVisible();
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
  await turn(page, 'Tests');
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
  await turn(page, 'Request');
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
  await turn(page, 'Tests');
  await page.getByRole('checkbox', { name: 'HbA1c', exact: true }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await turn(page, 'Request');
  await expect(lines(page)).toHaveCount(3);
  await expect(lines(page).nth(0)).toContainText('CBC');
  await expect(lines(page).nth(1)).toContainText('UA');
  await expect(lines(page).nth(2)).toContainText('HbA1c');
});

test('removing a package leaves what was there before it', async ({ page }) => {
  await open(page);
  await turn(page, 'Tests');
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
  await turn(page, 'Tests');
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
  await turn(page, 'Tests');
  await page.getByRole('searchbox', { name: 'Search tests' }).fill('hdl');
  const hdl = page.getByRole('checkbox', { name: /^HDL Cholesterol, included in/ });
  await hdl.click();
  await expect(page.getByText('HDL is part of Lipid profile.')).toBeVisible();
  await expect(tab(page, 'Labs')).toHaveAccessibleName('Labs, 1 test');
  await shot(page, 'included');
  await page.getByRole('button', { name: 'Add anyway' }).click();
  await expect(tab(page, 'Labs')).toHaveAccessibleName('Labs, 2 tests');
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
  await expect(most).toBeChecked();
  await most.click();
  await expect(page.getByRole('list', { name: 'Tests on the request' })).toHaveCount(0);
});

test('shares the patient with the prescription and is saved with it', async ({ page }) => {
  await open(page);
  await page.getByLabel('Patient name').fill('Maria Santos');
  await field(page).fill('CBC, TSH');
  await field(page).press('Enter');
  await tab(page, 'Rx').click();
  if (isPhone(page)) await page.getByRole('tab', { name: 'Prescription' }).click();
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

test('asks on the line about what it does not know, and never picks', async ({ page }) => {
  await open(page);
  await field(page).fill('CBC, glucose, creatinin, lipd profile, ihi');
  await page.getByRole('option', { name: 'Add these 5 tests' }).click();
  await expect(page.getByText('Added 5 tests. 3 to check.')).toBeVisible();
  await expect(lines(page).nth(1)).toContainText('Which glucose?');
  await expect(lines(page).nth(2)).toContainText('creatinin');
  await expect(lines(page).nth(4)).toContainText('Not in the list. Printed as typed.');
  await shot(page, 'doubts');
  await lines(page).nth(1).getByRole('button', { name: 'Fasting Blood Sugar' }).click();
  await expect(lines(page).nth(1)).toContainText('Fast 8–12 hours');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(lines(page).nth(1)).toContainText('Which glucose?');
  await lines(page).nth(1).getByRole('button', { name: 'Keep glucose as typed' }).click();
  await expect(lines(page).nth(1)).toContainText('Not in the list. Printed as typed.');
  // The question outlives a reload.
  await page.reload();
  await expect(lines(page).nth(2)).toContainText('Did you mean this?');
  await lines(page).nth(2).getByRole('button', { name: 'Serum Creatinine' }).click();
  await expect(lines(page).nth(2)).toContainText('Crea');
  await expect(lines(page)).toHaveCount(5);
});

test('a word for several tests adds all of them only when told to', async ({ page }) => {
  await open(page);
  await field(page).fill('thyroid');
  await field(page).press('Enter');
  await expect(page.getByText('Tap the one you want')).toBeVisible();
  await expect(tab(page, 'Labs')).toHaveAccessibleName('Labs');
  await field(page).fill('TFT, CBC');
  await field(page).press('Enter');
  await lines(page).first().getByRole('button', { name: 'All 3' }).click();
  await expect(lines(page)).toHaveCount(4);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(lines(page)).toHaveCount(2);
  await expect(lines(page).first()).toContainText('TFT');
});

test('takes a package in a list for its tests', async ({ page }) => {
  await open(page);
  await field(page).fill('Basic Health Package, ESR, FT4');
  await page.getByRole('option', { name: 'Add these 19 tests' }).click();
  await expect(lines(page)).toHaveCount(19);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(lines(page)).toHaveCount(0);
});

test('opens any category in two taps on phones', async ({ page }) => {
  test.skip(!isPhone(page), 'Wide screens list them all');
  await open(page);
  await turn(page, 'Tests');
  await page.getByRole('checkbox', { name: 'ESR', exact: true }).click();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole('button', { name: 'All categories' }).click();
  const sheet = page.getByRole('dialog', { name: 'Categories' });
  await expect(sheet.getByRole('button', { name: 'Blood count and clotting, 1 on the request' })).toBeVisible();
  const names = await sheet.getByRole('button').evaluateAll((all) => all.map((el) => ({ name: el.getAttribute('aria-label'), height: el.getBoundingClientRect().height, cut: el.scrollWidth > el.clientWidth + 1 })));
  const cells = names.filter(({ name }) => name && name !== 'Close');
  expect(cells.length).toBeGreaterThanOrEqual(21);
  expect(cells.filter(({ height, cut }) => height < 48 || cut)).toEqual([]);
  await shot(page, 'categories-320');
  for (const { name } of cells) {
    await sheet.getByRole('button', { name: name!, exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('radio', { name: name!, exact: true })).toBeChecked();
    await expect(page.getByRole('radio', { name: name!, exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name!).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'All categories' }).click();
  }
  await sheet.getByRole('button', { name: 'X-ray', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Chest X-ray PA', exact: true })).toBeVisible();
});

test('says when changed instructions are not printed, and prints them from the page', async ({ page }) => {
  await open(page);
  await field(page).fill('FBS');
  await field(page).press('Enter');
  await expect(page.getByText('Not printed')).toHaveCount(0);
  await page.getByRole('button', { name: 'FBS, details' }).click();
  await page.getByLabel('Instructions for FBS').fill('NPO from 10 PM.');
  await expect(page.getByText('Not printed')).toBeVisible();
  await shot(page, 'not-printed');
  await page.getByRole('button', { name: 'View page' }).click();
  const sheet = page.getByRole('group', { name: 'Lab request page' }).first();
  await expect(sheet).toBeVisible();
  const print = page.getByRole('main').getByRole('checkbox', { name: /Print the instructions/ }).filter({ visible: true });
  await expect(print).not.toBeChecked();
  await print.click();
  await expect(print).toBeChecked();
  await shot(page, 'page-chip');
  await page.getByRole('button', { name: 'Back to the form' }).click();
  await expect(page.getByText('Not printed')).toHaveCount(0);
});

test('words the instructions for the patient, and keeps what the doctor rewrites', async ({ page }) => {
  await open(page);
  await field(page).fill('urinalysis');
  await field(page).press('Enter');
  const line = lines(page).first();
  const sex = async (name: 'Male' | 'Female') => {
    if (isPhone(page)) await turn(page, 'Request');
    await page.getByRole('radio', { name, exact: true }).check();
  };
  await expect(line).toContainText('For women: after menstruation');
  await sex('Male');
  await expect(line).toContainText('clean-catch urine.');
  await expect(line).not.toContainText('menstruation');
  await sex('Female');
  await expect(line).toContainText('After menstruation, wait 3 full days.');
  await sex('Male');
  await page.getByRole('button', { name: 'UA, details' }).click();
  await expect(page.getByText('Worded for this patient’s age and sex.')).toBeVisible();
  await shot(page, 'suited');
  await page.getByLabel('Instructions for UA').fill('Midstream urine before 9 AM.');
  await sex('Female');
  await expect(line).toContainText('Midstream urine before 9 AM.');
});
