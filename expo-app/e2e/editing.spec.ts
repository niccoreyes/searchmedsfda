import { expect, test as base, type Locator, type Page } from '@playwright/test';

import { PASSPHRASE, setPassphrase } from './passphrase';

const test = base.extend<{ watched: void }>({
  watched: [
    async ({ context }, use) => {
      const problems: string[] = [];
      context.on('page', watch);
      context.pages().forEach(watch);
      function watch(page: Page) {
        page.on('pageerror', (error) => !/ResizeObserver loop/.test(String(error)) && problems.push(String(error)));
        page.on('console', (message) => {
          if (message.type() === 'error' && !/ERR_|Failed to load resource|access.control|Load failed/i.test(message.text())) problems.push(message.text());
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

const isPhone = (page: Page) => page.viewportSize()!.width < 600;
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function toForm(page: Page) {
  await page.goto('/#rx');
  await expect(field(page, 'Patient name')).toBeVisible();
}

/** A medicine typed by hand. */
async function addCustom(page: Page, number: number, values: Record<string, string>) {
  await button(page, 'Custom medicine, not in the list').click();
  await expect(field(page, `Generic name ${number}`)).toBeFocused();
  for (const [label, value] of Object.entries(values)) await field(page, `${label} ${number}`).fill(value);
}

const names = (page: Page, count: number) =>
  Promise.all(Array.from({ length: count }, (_, i) => page.getByRole('group', { name: `Medicine ${i + 1}`, exact: true }).locator('[dir]').nth(1).innerText()));

async function showPreview(page: Page) {
  if (isPhone(page)) await button(page, 'Show preview').click();
  return page.getByTestId('rx-preview');
}

test('a custom medicine is edited, previewed while typing and copied as text', async ({ page, context, browserName }) => {
  await toForm(page);
  // Folded on phones, open where there is room.
  await expect(page.getByTestId('rx-preview')).toHaveCount(isPhone(page) ? 0 : 1);
  await button(page, 'Copy as text').click();
  await expect(page.getByText('No items to copy.')).toBeVisible();
  const preview = await showPreview(page);
  await expect(preview).toHaveText('No medications added yet');

  await addCustom(page, 1, { 'Generic name': ' Zinc oxide + calamine ', Form: 'Lotion', Quantity: '1', Sig: 'Apply twice a day' });
  await addCustom(page, 2, { 'Generic name': 'Cetirizine', 'Brand name': 'Sample', Strength: '10 mg', Form: 'Tablet', Quantity: '10', Sig: '1 tablet at night' });
  await expect(preview).toContainText('2. Cetirizine (Sample) 10 mg Tablet #10');
  await field(page, 'Sig 2').fill('1 tablet daily');
  await expect(preview).toContainText('Sig. 1 tablet daily');
  await field(page, 'Additional notes').fill('Return in a week.\nDrink water.');

  // What reaches the clipboard: read back where the browser allows it, otherwise the text handed over.
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  else await page.evaluate(() => {
    navigator.clipboard.writeText = (text) => {
      (window as { copied?: string }).copied = window.event?.type === 'click' ? text : 'not copied during the press';
      return Promise.resolve();
    };
  });
  await button(page, 'Copy as text').click();
  await expect(page.getByText('Copied to clipboard.')).toBeVisible();
  const copied = await page.evaluate(() => (window as { copied?: string }).copied ?? navigator.clipboard.readText());
  expect(copied).toBe('1. Zinc oxide + calamine  Lotion #1\nSig. Apply twice a day\n\n2. Cetirizine (Sample) 10 mg Tablet #10\nSig. 1 tablet daily');

  await page.evaluate(() => (navigator.clipboard.writeText = () => Promise.reject(new Error('refused'))));
  await button(page, 'Copy as text').click();
  await expect(page.getByText(/Copy failed/)).toBeVisible();

  await page.reload();
  await expect(field(page, 'Additional notes')).toHaveValue('Return in a week.\nDrink water.');
  await expect(field(page, 'Sig 2')).toHaveValue('1 tablet daily');
});

test('rewording a listed medicine says that its number and code are gone', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/^6\d,\d{3} drugs/)).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('neozep');
  await page.getByRole('button', { name: /^Add to Rx/ }).first().click();
  await page.goto('/#rx');
  const note = page.getByText('Wording changed, so the registration number and drug code were removed.');
  await field(page, 'Sig 1').fill('1 tablet');
  await button(page, 'Edit name and strength of medicine 1').click();
  await expect(note).toHaveCount(0);
  await field(page, 'Strength 1').fill('1 g');
  await expect(note).toBeVisible();
  await expect(field(page, 'Strength 1')).toBeFocused();
});

test('order changes and removals keep the focus and are spoken', async ({ page }) => {
  await toForm(page);
  for (const [i, name] of ['Alpha', 'Bravo', 'Charlie'].entries()) await addCustom(page, i + 1, { 'Generic name': name });
  const said = page.getByRole('status');

  await button(page, 'Move medicine 3 up').focus();
  await page.keyboard.press('Enter');
  await expect(button(page, 'Move medicine 2 up')).toBeFocused();
  await expect(said.getByText('Moved Charlie to position 2 of 3.')).toBeAttached();
  await page.keyboard.press('Enter');
  // At the top the up button is off, so the focus goes to the down button.
  await expect(button(page, 'Move medicine 1 down')).toBeFocused();
  expect(await names(page, 3)).toEqual(['Charlie', 'Alpha', 'Bravo']);

  await button(page, 'Duplicate medicine 2').click();
  await expect(page.getByRole('group', { name: 'Medicine 3', exact: true })).toBeFocused();
  expect(await names(page, 4)).toEqual(['Charlie', 'Alpha', 'Alpha', 'Bravo']);

  await button(page, 'Remove medicine 3').click();
  await expect(button(page, 'Undo removing Alpha')).toBeFocused();
  await expect(said.getByText('Removed Alpha. 3 medicines left.')).toBeAttached();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'Medicine 3', exact: true })).toBeFocused();
  expect(await names(page, 4)).toEqual(['Charlie', 'Alpha', 'Alpha', 'Bravo']);

  await button(page, 'Clear all medicines').click();
  const question = page.getByRole('alertdialog', { name: 'Remove all medicines?' });
  await expect(question.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(field(page, 'Sig 4')).toBeVisible();
  await button(page, 'Clear all medicines').click();
  await question.getByRole('button', { name: 'Remove all' }).click();
  await expect(page.getByText('No medicines yet')).toBeVisible();
  await expect(button(page, 'Custom medicine, not in the list')).toBeFocused();
});

/** The fields in the order the Next key visits them. Sex is a choice, which Next passes over. */
const PRESCRIBER = ['Prescriber name', 'Specialty', 'Clinic name', 'Clinic address', 'Email', 'Phone', 'PRC number', 'PTR number', 'S2 number'];

test('a whole prescription by keyboard: Next runs in reading order and no letter strays', async ({ page, browserName }) => {
  await toForm(page);
  // Safari reaches buttons and links with Option-Tab.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const tabTo = async (target: Locator) => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press(tab);
      if (await target.evaluate((element) => element === document.activeElement)) return;
    }
    throw new Error(`Tab never reached ${target}`);
  };
  const typeAndNext = async (label: string, text: string) => {
    await expect(field(page, label)).toBeFocused();
    await page.keyboard.type(text);
    await expect(field(page, label)).toHaveValue(text);
    await page.keyboard.press('Enter');
  };
  /** On wide screens the results of the search stand before the form. */
  const skipResults = async () => {
    if (page.viewportSize()!.width < 840) return;
    await tabTo(button(page, 'Go to the form'));
    await page.keyboard.press('Enter');
  };
  await skipResults();
  await tabTo(button(page, 'Add your details'));
  await page.keyboard.press('Enter');
  const prescriber = ['Juan Dela Cruz, MD', 'Family Medicine', 'Sample Clinic', '1 Sample Road', 'doctor@example.com', '000 0000', '0012345', '0067890', 'S2-01'];
  for (const [i, label] of PRESCRIBER.entries()) await typeAndNext(label, prescriber[i]!);
  await typeAndNext('Patient name', 'Maria Santos');
  await typeAndNext('Age', '34');
  // On phones the keyboard closes, so that the choice of sex is seen.
  if (await page.evaluate(() => !matchMedia('(pointer: fine)').matches)) {
    await expect(field(page, 'Age')).not.toBeFocused();
    await tabTo(field(page, 'Patient address'));
  }
  await typeAndNext('Patient address', '12 Example Street');
  await expect(page.getByRole('combobox', { name: 'Find by name' })).toBeFocused();
  await expect(field(page, 'PRC number')).toHaveValue('0012345');

  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
  await expect(button(page, 'Custom medicine, not in the list')).toBeFocused();
  await page.keyboard.press('Enter');
  for (const [label, text] of [['Generic name', 'Cetirizine'], ['Brand name', 'Sample'], ['Strength', '10 mg'], ['Form', 'Tablet'], ['Quantity', '10'], ['Sig', '1 tablet at night']] as const) {
    await typeAndNext(`${label} 1`, text);
  }
  await tabTo(field(page, 'Additional notes'));
  await page.keyboard.type('Rest.');
  await tabTo(button(page, 'Save'));
  await page.keyboard.press('Enter');
  await expect(field(page, 'Passphrase')).toBeFocused();
  await page.keyboard.type(PASSPHRASE);
  await tabTo(field(page, 'Passphrase again'));
  await page.keyboard.type(PASSPHRASE);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Saved on this device. Maria Santos, 1 medicine.')).toBeVisible();
  // Round from the end of the page to its start.
  await skipResults();
  await tabTo(button(page, 'Saved patients'));
  await page.keyboard.press('Enter');
  await tabTo(button(page, 'New prescription for Maria Santos'));
  await page.keyboard.press('Enter');
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');

  // Once filled, the prescriber is one line above the patient.
  await page.reload();
  await expect(button(page, 'Edit prescriber')).toBeVisible();
  await expect(field(page, 'PRC number')).toHaveCount(0);
});

test('typing survives an immediate reload and a closed tab', async ({ page, context }) => {
  await toForm(page);
  await field(page, 'Patient name').pressSequentially('Juan Dela Cruz', { delay: 40 });
  await page.reload();
  await expect(field(page, 'Patient name')).toHaveValue('Juan Dela Cruz');
  await field(page, 'Age').fill('50');
  await page.close({ runBeforeUnload: true });
  const again = await context.newPage();
  await toForm(again);
  await expect(field(again, 'Age')).toHaveValue('50');
});

test('two open tabs never replace each other without a choice', async ({ page, context }) => {
  await toForm(page);
  await field(page, 'Patient name').fill('Juan Dela Cruz');
  const other = await context.newPage();
  await toForm(other);
  await expect(field(other, 'Patient name')).toHaveValue('Juan Dela Cruz');
  await field(other, 'Patient name').fill('Maria Santos');

  const warning = page.getByText(/Another tab changed the unfinished prescription/);
  await expect(warning).toBeVisible();
  await expect(field(page, 'Patient name')).toHaveValue('Juan Dela Cruz');
  // Nothing typed here is written over the other tab's work until the doctor chooses.
  await field(page, 'Age').fill('61');
  await other.reload();
  await expect(field(other, 'Patient name')).toHaveValue('Maria Santos');
  await expect(field(other, 'Age')).toHaveValue('');

  // Nor may Save replace a prescription the other tab saved.
  await button(page, 'Save').click();
  await expect(page.getByText(/^Not saved\. First choose/)).toBeVisible();

  await button(page, 'Keep this one').click();
  await expect(warning).toBeHidden();
  await expect(other.getByText(/Another tab changed/)).toBeVisible();
  await button(other, 'Use the other tab’s').click();
  await expect(field(other, 'Patient name')).toHaveValue('Juan Dela Cruz');
  await expect(field(other, 'Age')).toHaveValue('61');
  await button(other, 'Undo').click();
  await expect(field(other, 'Patient name')).toHaveValue('Maria Santos');
});

test('from Saved: repeat a past prescription, or a new one for the same patient', async ({ page }) => {
  await toForm(page);
  await field(page, 'Patient name').fill('Maria Santos');
  await field(page, 'Age').fill('34');
  await field(page, 'Date').fill('2026-01-05');
  await addCustom(page, 1, { 'Generic name': 'Alpha', Sig: '1 daily' });
  await button(page, 'Save').click();
  await setPassphrase(page);
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();
  const today = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));

  await button(page, 'Saved patients').click();
  await button(page, 'New prescription for Maria Santos').click();
  await expect(field(page, 'Patient name')).toHaveValue('Maria Santos');
  await expect(field(page, 'Age')).toHaveValue('34');
  await expect(field(page, 'Date')).toHaveValue(today);
  await expect(page.getByText('No medicines yet')).toBeVisible();
  await addCustom(page, 1, { 'Generic name': 'Bravo' });
  await button(page, 'Save').click();
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();

  await button(page, 'New prescription').click();
  // It is saved, so nothing is asked.
  await expect(field(page, 'Patient name')).toHaveValue('');
  await field(page, 'Patient name').fill('Juan Dela Cruz');
  await button(page, 'Saved patients').click();
  await button(page, 'Earlier (1) prescriptions of Maria Santos').click();
  await button(page, 'Repeat Maria Santos, 2026-01-05').click();
  await expect(field(page, 'Sig 1')).toHaveValue('1 daily');
  await expect(field(page, 'Date')).toHaveValue(today);
  // What was being written is not lost.
  await button(page, 'Undo').click();
  await expect(field(page, 'Patient name')).toHaveValue('Juan Dela Cruz');
});
