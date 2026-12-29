import { expect, test as base, type Page } from '@playwright/test';

import type {} from '../src/bench.web';
import { encodePack } from '../src/drugs/pack';

const LIST = '**/drugs/*';
const HEADER = 'Registration Number,Generic Name,Brand Name,Dosage Strength,Dosage Form,Classification,Pharmacologic Category,Manufacturer,Expiry Date';
const CSV = [
  HEADER,
  'T-1,Testgeneric,Testbrand,10 mg,Tablet,Prescription Drug (Rx),Sample,Example Maker,02 January 2020',
  'T-2,Othergeneric,None,5 mg,Capsule,Household Remedy,Sample,Example Maker,02 January 2099',
].join('\n');
const file = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

const test = base.extend<{ watched: void }>({
  watched: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => !/ResizeObserver loop/.test(String(error)) && problems.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error' && !/ERR_|Failed to load resource|access.control|Load failed/i.test(message.text())) problems.push(message.text());
      });
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const isPhone = (page: Page) => page.viewportSize()!.width < 600;
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search drugs' });
const status = (page: Page) => page.getByRole('status').first();
const total = async (page: Page) => Number(/([\d,]+) (?:found|listed)/.exec(await status(page).innerText())![1]!.replaceAll(',', ''));
const chip = (page: Page, name: RegExp) => page.getByRole('checkbox', { name });
/** The boxes lie invisibly over their chips. */
const toggle = (page: Page, name: RegExp) => chip(page, name).click({ force: true });
const view = (page: Page, name: 'Cards' | 'Table' | 'List') => page.getByRole('radio', { name }).click({ force: true });
const cards = (page: Page) => page.getByRole('listitem');

async function open(page: Page) {
  await page.goto('/');
  await expect(page.getByText(/^6\d,\d{3} drugs/)).toBeVisible();
  await expect(status(page)).toContainText('listed');
}

async function find(page: Page, query: string) {
  await search(page).fill(query);
  await expect(status(page)).toContainText('found');
}

test('filters follow today, and say what they hide', async ({ page }) => {
  await open(page);
  await find(page, 'amox');
  const plain = await total(page);
  await toggle(page, /^Rx only/);
  await expect.poll(() => total(page)).toBeLessThan(plain);
  const rx = await total(page);
  await toggle(page, /^OTC only/);
  await expect(chip(page, /^Rx only/)).not.toBeChecked();
  await expect.poll(() => total(page)).not.toBe(rx);
  await toggle(page, /^OTC only/);
  await expect.poll(() => total(page)).toBe(plain);
  await toggle(page, /^Generic only/);
  await expect.poll(() => total(page)).toBeLessThan(plain);

  await toggle(page, /^Generic only/);
  await find(page, 'catheter foley');
  await expect(page.getByText(/matches are hidden by the filters/)).toBeVisible();
  await page.getByRole('button', { name: 'Show hidden' }).click();
  await expect(chip(page, /^Devices/)).toBeChecked();
  await expect.poll(() => total(page)).toBeGreaterThan(0);
  // Not remembered, as today.
  await page.reload();
  await expect(chip(page, /^Devices/)).not.toBeChecked();
});

test('the column menu narrows the search', async ({ page }) => {
  await open(page);
  await find(page, 'unilab');
  const everywhere = await total(page);
  await page.getByLabel('Search in').selectOption('generic');
  await expect(page.getByText('No drugs found')).toBeVisible();
  await page.getByLabel('Search in').selectOption('manufacturer');
  await expect.poll(() => total(page)).toBeGreaterThan(0);
  expect(await total(page)).toBeLessThanOrEqual(everywhere);
});

test('more drugs come while scrolling, and a new search starts at the top', async ({ page }) => {
  await open(page);
  await find(page, 'cefuroxime');
  const all = await total(page);
  expect(all).toBeGreaterThan(100);
  const end = page.getByText(`All ${all} are listed`);
  await expect(end).toHaveCount(0);
  const top = () => cards(page).first().boundingBox();
  const scroll = (by: number) =>
    page.evaluate((by) => {
      const list = [...document.querySelectorAll<HTMLElement>('*')].find((el) => el.scrollHeight > el.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(el).overflowY) && el.querySelector('[role=listitem], table'))!;
      list.scrollTop += by;
    }, by);
  await expect(async () => {
    await scroll(1e6);
    await expect(end).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 20_000, intervals: [100] });
  await expect(page.getByRole('button', { name: /^(Next|Previous) page/ })).toHaveCount(0);
  // Typed letter by letter: going back to the top must not take the cursor away.
  await search(page).click();
  await search(page).press('ControlOrMeta+a');
  await page.keyboard.type('amox', { delay: 60 });
  await expect(search(page)).toHaveValue('amox');
  await expect(search(page)).toBeFocused();
  await expect(cards(page).first()).toContainText(/amox/i);
  await expect(status(page)).toBeInViewport();
  await expect.poll(async () => (await top())?.y ?? -1).toBeGreaterThan(0);

  if (!isPhone(page)) {
    await view(page, 'Table');
    const rows = page.locator('tbody tr');
    await expect(rows).not.toHaveCount(0);
    await page.waitForTimeout(500);
    const before = await rows.count();
    expect(before).toBe(50);
    await scroll(1e6);
    await expect.poll(() => rows.count()).toBeGreaterThan(before);
    await page.waitForTimeout(300);
    const regs = await rows.evaluateAll((all) => all.map((row) => (row as HTMLTableRowElement).innerText));
    expect(new Set(regs).size).toBe(regs.length);
  }
});

test('the list goes on after a click on Add and a press of Page Down', async ({ page }) => {
  test.skip(isPhone(page));
  await open(page);
  await page.getByRole('button', { name: /^Add to Rx/ }).first().click();
  const more = page.getByRole('button', { name: /^Show more/, includeHidden: true });
  await expect(async () => {
    await page.keyboard.press('PageDown');
    await page.mouse.wheel(0, 3000);
    expect(await more.first().getAttribute('aria-label', { timeout: 200 })).not.toMatch(/, 50 of/);
  }).toPass({ timeout: 20_000, intervals: [100] });
});

test('the list does not grow by itself, nor while another screen is open', async ({ page }) => {
  await open(page);
  const more = page.getByRole('button', { name: /^Show more/, includeHidden: true });
  await page.waitForTimeout(500);
  const before = await more.first().getAttribute('aria-label');
  expect(before).toMatch(/^Show more, 50 of/);
  await page.waitForTimeout(500);
  await page.getByRole('navigation').getByRole('link', { name: 'About' }).click();
  await page.waitForTimeout(1000);
  expect(await more.first().getAttribute('aria-label')).toBe(before);
});

test('table on wide screens, sortable list on narrow ones', async ({ page }) => {
  await open(page);
  await find(page, 'amlodipine valsartan');
  await view(page, isPhone(page) ? 'List' : 'Table');
  if (isPhone(page)) {
    await expect(page.locator('table')).toHaveCount(0);
    await page.getByLabel('Sort by').selectOption('brand');
    await page.getByRole('button', { name: /^Ascending/ }).click();
    await expect(page.getByRole('button', { name: /^Descending/ })).toBeVisible();
    await expect(cards(page).first()).toContainText(/Reg\./);
  } else {
    const table = page.getByRole('table');
    await expect(table).toBeVisible();
    const brands = () => table.locator('tbody tr td:nth-child(2)').allInnerTexts();
    const header = table.getByRole('columnheader', { name: 'Brand name' });
    await header.getByRole('button').click();
    await expect(header).toHaveAttribute('aria-sort', 'ascending');
    await expect.poll(async () => {
      const found = (await brands()).map((b) => b.toLowerCase());
      return found.every((b, i) => i === 0 || found[i - 1]! <= b);
    }).toBe(true);
    const first = (await brands())[0];
    await header.getByRole('button').focus();
    await page.keyboard.press('Enter');
    await expect(header).toHaveAttribute('aria-sort', 'descending');
    await expect.poll(async () => (await brands())[0]).not.toBe(first);
    // The table scrolls inside its own box, not the page.
    const box = page.getByRole('region', { name: 'Results table' });
    expect(await box.evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX === 'auto')).toBe(true);
    await table.getByRole('button', { name: /^Add to Rx/ }).first().click();
    await expect(page.getByText(/^Added /)).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

const box = (page: Page) => page.getByRole('combobox', { name: 'Find by name' });
const options = (page: Page) => page.getByRole('listbox', { name: 'Matches' }).getByRole('option');
const medicine = (page: Page, number: number) => page.getByRole('group', { name: `Medicine ${number}`, exact: true });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });

async function openForm(page: Page) {
  await open(page);
  if (page.viewportSize()!.width < 840) await page.getByRole('tab', { name: /^Prescription/ }).click();
}

test('quick add works from the keyboard and follows the filters', async ({ page }) => {
  await openForm(page);
  await box(page).fill('losartan');
  // Ten matches, and the words as typed.
  await expect(options(page)).toHaveCount(11);
  const second = (await options(page).nth(1).innerText()).split('\n')[0]!.split('  ')[0]!;
  await box(page).press('ArrowDown');
  await box(page).press('ArrowDown');
  await expect(options(page).nth(1)).toHaveAttribute('aria-selected', 'true');
  await box(page).press('Enter');
  await expect(box(page)).toHaveValue('');
  await expect(medicine(page, 1)).toContainText(second.replace(/\s*\(.*/, ''));
  await expect(isPhone(page) ? field(page, 'Quantity 1') : box(page)).toBeFocused();

  await box(page).fill('foley catheter');
  await expect(page.getByText(/No matches.*hidden by the search filters/)).toBeVisible();
  await box(page).press('Enter');
  await expect(page.getByText('Nothing was added.')).toBeVisible();
  await expect(medicine(page, 2)).toHaveCount(0);
  await options(page).last().click();
  await expect(page.getByRole('group', { name: 'Device 2', exact: true })).toContainText('foley catheter');
});

test('the plain medicine comes first, and the key never picks between products', async ({ page }) => {
  await openForm(page);
  for (const [i, name] of ['losartan', 'metformin', 'omeprazole', 'amlodipine 5mg'].entries()) {
    await box(page).fill('');
    // At once, before the matches are there, and again when they are.
    await box(page).pressSequentially(name);
    await box(page).press('Enter');
    await expect(page.getByText(/^(Tap|Choose) the one you want/)).toBeVisible();
    await box(page).press('Enter');
    await expect(options(page).first()).toContainText(new RegExp(`^${name.split(' ')[0]}`, 'i'));
    await expect(options(page).first()).not.toContainText(/\+/);
    await expect(medicine(page, 1), `${i}`).toHaveCount(0);
    await expect(box(page)).toHaveValue(name);
  }
  // Only one product has this name and strength.
  await box(page).fill('cozaar 50');
  await box(page).press('Enter');
  await expect(medicine(page, 1)).toContainText(/cozaar/i);
  await expect(medicine(page, 1)).toContainText('50 mg');
  await expect(medicine(page, 2)).toHaveCount(0);
});

test('a misspelt name leads to the listed one, in quick add and in the search', async ({ page }) => {
  await open(page);
  await search(page).fill('amoxicilin 500');
  await page.getByRole('button', { name: 'Search for Amoxicillin 500' }).click();
  await expect(search(page)).toHaveValue('Amoxicillin 500');
  await expect(cards(page).first()).toContainText(/^Amoxicillin/);
  await openForm(page);
  await box(page).fill('azitromycin');
  await page.getByRole('button', { name: 'Search for Azithromycin' }).click();
  await expect(options(page).first()).toContainText(/^Azithromycin/);
  await expect(medicine(page, 1)).toHaveCount(0);
});

test('a name that is not in the list goes from the search to its quantity', async ({ page }) => {
  await open(page);
  await search(page).fill('VCO oil zinc cream');
  await page.getByRole('button', { name: 'Add “VCO oil zinc cream” to Rx as typed' }).click();
  await expect(medicine(page, 1)).toContainText('VCO oil zinc cream');
  await expect(field(page, 'Quantity 1')).toBeFocused();
});

for (const size of [{ width: 390, height: 844 }, { width: 360, height: 740 }]) {
  test(`three medicines without scrolling at ${size.width} px`, async ({ page }) => {
    test.skip(!isPhone(page), 'With a real keyboard the cursor stays in the box');
    await page.setViewportSize(size);
    await openForm(page);
    const wanted = ['losartan 50', 'metformin 500', 'amoxicillin 500mg'];
    for (const [i, name] of wanted.entries()) {
      const n = i + 1;
      if (i) await page.getByRole('button', { name: 'Add another medicine' }).tap();
      await (i ? expect(box(page)).toBeFocused() : box(page).tap());
      await expect(box(page)).toBeInViewport({ ratio: 1 });
      await page.keyboard.type(name);
      await expect(options(page).first()).toContainText(new RegExp(`^${name.split(' ')[0]}`, 'i'));
      await expect(options(page).first()).toBeInViewport();
      await options(page).first().tap();
      await expect(field(page, `Quantity ${n}`)).toBeFocused();
      // The upper half stays free above the keyboard.
      await expect.poll(async () => (await medicine(page, n).boundingBox())!.y).toBeLessThan(size.height / 4);
      await page.keyboard.type(`${n}0`);
      await page.keyboard.press('Enter');
      await expect(field(page, `Sig ${n}`)).toBeFocused();
      await page.keyboard.type(`1 capsule on day ${n}`);
      if (i === 2) await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-loop-${size.width}.png` });
    }
    for (const [i, name] of wanted.entries()) {
      await expect(medicine(page, i + 1)).toContainText(new RegExp(name.split(' ')[0]!, 'i'));
      await expect(field(page, `Quantity ${i + 1}`)).toHaveValue(`${i + 1}0`);
      await expect(field(page, `Sig ${i + 1}`)).toHaveValue(`1 capsule on day ${i + 1}`);
    }
  });
}

test('the matches of the last medicine never open under the next one', async ({ page }) => {
  await openForm(page);
  await box(page).fill('losartan 50');
  await options(page).first().click();
  await expect(medicine(page, 1)).toContainText(/losartan/i);
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const first = document.getElementById('quick-add-option-0');
      if (first) seen.push(first.innerText);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await box(page).fill('metformin 500');
  await expect(options(page).first()).toContainText(/^Metformin/);
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.filter((text) => !/^Metformin/i.test(text))).toEqual([]);
});

test('a suggested quantity still goes to the medicine that was just picked', async ({ page }) => {
  await openForm(page);
  for (const n of [1, 2]) {
    await box(page).fill('amoxicillin 500mg');
    await options(page).filter({ hasText: /capsule/i }).first().click();
    await field(page, `Sig ${n}`).fill(`1 capsule three times a day for ${n * 7} days`);
    await medicine(page, n).getByRole('button', { name: new RegExp(`^Quantity ${n * 21},`) }).click();
  }
  await expect(field(page, 'Quantity 1')).toHaveValue('21');
  await expect(field(page, 'Quantity 2')).toHaveValue('42');
});

test('the key on Sig goes to the next medicine without a quantity', async ({ page }) => {
  await openForm(page);
  for (const name of ['Alpha cream', 'Bravo cream']) {
    await box(page).fill(name);
    await options(page).last().click();
  }
  await field(page, 'Sig 2').fill('thin layer');
  await field(page, 'Sig 2').press('Enter');
  await expect(field(page, 'Quantity 1')).toBeFocused();
  await field(page, 'Quantity 1').fill('1');
  await field(page, 'Quantity 2').fill('1');
  await field(page, 'Sig 1').fill('thin layer');
  await field(page, 'Sig 1').press('Enter');
  await expect(field(page, 'Sig 1')).toHaveValue('thin layer');
});

test('a long sig takes up to three lines and never runs under its label', async ({ page }) => {
  await openForm(page);
  await box(page).fill('Alpha cream');
  await options(page).last().click();
  const sig = field(page, 'Sig 1');
  const height = async () => (await sig.boundingBox())!.height;
  const short = await height();
  await sig.fill('apply a thin layer to both hands and both feet twice a day after washing, '.repeat(4));
  await expect.poll(height).toBeGreaterThan(short + 30);
  expect(await height()).toBeLessThan(short + 60);
  // The part that scrolls starts below the label.
  const label = (await medicine(page, 1).getByText('Sig', { exact: true }).boundingBox())!;
  const top = await sig.evaluate((area) => area.getBoundingClientRect().y + area.clientTop);
  expect(top).toBeGreaterThanOrEqual(label.y + label.height - 2);
  await sig.fill('thin layer');
  await expect.poll(height).toBe(short);
});

test('an age in months or days is one tap, and years need none', async ({ page }) => {
  await openForm(page);
  const unit = page.getByRole('group', { name: 'Unit of the age' });
  await field(page, 'Age').fill('8');
  await unit.getByRole('button', { name: '8 months' }).click();
  await expect(field(page, 'Age')).toHaveValue('8 months');
  await unit.getByRole('button', { name: 'Back to 8 years' }).click();
  await expect(field(page, 'Age')).toHaveValue('8');
  await field(page, 'Age').fill('37');
  await expect(unit).toHaveCount(0);
});

test('a loaded file is labelled, stays after a reload, and can be undone', async ({ page }) => {
  await open(page);
  const openSheet = () => page.getByRole('button', { name: 'Drug list' }).click();
  const sheet = page.getByRole('dialog', { name: 'Drug list' });
  const choose = async (name: string, text: string) => {
    const chooser = page.waitForEvent('filechooser');
    await sheet.getByRole('button', { name: 'Load your own CSV' }).click();
    await (await chooser).setFiles(file(name, text));
  };

  await openSheet();
  await expect(sheet.getByText('Source: The list that came with the app')).toBeVisible();
  await choose('notes.csv', 'name,age\nsample,1\n');
  await expect(sheet.getByText(/not an FDA drug list.*was not changed/)).toBeVisible();
  await choose('photo.png', 'x');
  await expect(sheet.getByText(/photo\.png is not one/)).toBeVisible();
  await choose('mine.csv', CSV);
  await expect(sheet.getByText('Loaded mine.csv.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText("Using your file mine.csv, not the app's drug list.")).toBeVisible();
  await expect(page.getByText('1 drug from your file mine.csv')).toBeVisible();
  // On phones the header holds the two sides of the document, and says this on the other screens.
  if (page.viewportSize()!.width >= 840) await expect(page.getByRole('img', { name: /file you loaded/ })).toBeVisible();
  await expect(page.getByText('Testgeneric')).toHaveCount(0);
  await expect(page.getByText('Household remedy', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('1 drug from your file mine.csv')).toBeVisible();
  // The check for a newer list runs after a few seconds; it must leave the file alone.
  await page.waitForTimeout(5000);
  await expect(page.getByText('1 drug from your file mine.csv')).toBeVisible();

  await openSheet();
  await sheet.getByRole('button', { name: "Use the app's list" }).click();
  await expect(sheet.getByText("Back to the app's drug list.")).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText(/^6\d,\d{3} drugs/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^6\d,\d{3} drugs/)).toBeVisible();
});

test('takes a file dropped on the page', async ({ page }) => {
  await open(page);
  const drop = async (name: string) => {
    const dataTransfer = await page.evaluateHandle(([name, text]) => {
      const data = new DataTransfer();
      data.items.add(new File([text!], name!, { type: 'text/csv' }));
      return data;
    }, [name, CSV]);
    await page.dispatchEvent('body', 'dragenter', { dataTransfer });
    await expect(page.getByText('Drop your CSV file to use it as the drug list')).toBeVisible();
    await page.dispatchEvent('body', 'drop', { dataTransfer });
  };
  await drop('list.txt');
  await expect(page.getByText(/list\.txt is not one/)).toBeVisible();
  await drop('dropped.csv');
  await expect(page.getByText('1 drug from your file dropped.csv')).toBeVisible();
});

test.describe(() => {
test.use({ serviceWorkers: 'block' });
test('reload takes the list from our website', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot answer a worker request in WebKit');
  await open(page);
  const list = encodePack('2027.1.1.0000', [{ reg: 'S-1', brand: 'Serverbrand', generic: 'Servergeneric', strength: '', form: '', classification: '', category: '', manufacturer: '', expiry: '' }]);
  await context.route(LIST, (route) => (route.request().url().endsWith('/latest.json') ? route.fulfill({ json: { version: '2027.1.1.0000', count: 1 } }) : route.fulfill({ body: list, contentType: 'text/plain; charset=utf-8' })));
  await page.getByRole('button', { name: 'Drug list' }).click();
  const sheet = page.getByRole('dialog', { name: 'Drug list' });
  await sheet.getByRole('button', { name: 'Reload from the server' }).click();
  await expect(sheet.getByText('The list from the server is now in use.')).toBeVisible();
  await expect(sheet.getByText('Source: Downloaded from the website of Rx Builder')).toBeVisible();
  await context.route(LIST, (route) => route.abort());
  await sheet.getByRole('button', { name: 'Reload from the server' }).click();
  await expect(sheet.getByText(/could not be reached.*was not changed/)).toBeVisible();
});
});

test('common searches answer within 50 ms', async ({ page }) => {
  await open(page);
  const times = await page.evaluate(async () => {
    const result: Record<string, number> = {};
    for (const query of ['', 'a', 'para', 'amox', 'met', 'losartan 50', 'amlo exfo', 'cefuroxime', 'paracetamol 500 mg tablet']) {
      const runs = [];
      for (let i = 0; i < 5; i++) runs.push((await window.__rxBench!.search(query)).ms);
      // The quickest of five: other work on the machine can only add to it.
      result[query] = Math.round(Math.min(...runs) * 10) / 10;
    }
    return result;
  });
  console.log(test.info().project.name, 'quickest ms', JSON.stringify(times));
  for (const [query, ms] of Object.entries(times)) expect(ms, query).toBeLessThan(50);
});

test('the Tab key gets past the results, and can ask for more', async ({ page, browserName }) => {
  test.skip(isPhone(page));
  await open(page);
  await page.getByRole('button', { name: /^Add to Rx/ }).first().focus();
  const more = page.getByRole('button', { name: /^Show more, 50 of/ });
  await expect(async () => {
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect(more).toBeFocused({ timeout: 5 });
  }).toPass({ intervals: [5], timeout: 20_000 });
  const last = await page.getByRole('button', { name: /^Details and prices/ }).last().getAttribute('aria-label');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^Show more, 100 of/ })).toBeVisible();
  // Goes on with the first new drug, not after the list.
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  const details = page.getByRole('button', { name: /^Details and prices/ });
  await expect(details.and(page.locator(':focus'))).toBeVisible();
  const before = await details.evaluateAll((all) => all[all.indexOf(document.activeElement as HTMLElement) - 1]?.getAttribute('aria-label'));
  expect(before).toBe(last);
});

test('shows the drug class, and finds by it', async ({ page }) => {
  await open(page);
  await find(page, 'omeprazole');
  await expect(cards(page).first()).toContainText('Proton Pump Inhibitor');
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-search-class.png` });
  await page.getByLabel('Search in').selectOption({ label: 'Search drug class' });
  await find(page, 'macrolide');
  await expect(cards(page).first()).toContainText(/macrolide/i);
  if (!isPhone(page)) {
    await view(page, 'Table');
    await page.getByRole('button', { name: 'Drug class' }).click();
    await expect(page.getByRole('columnheader', { name: 'Drug class' })).toHaveAttribute('aria-sort', 'ascending');
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-search-class-table.png` });
  }
});

test('medicines on the GAMOT list are marked, and can be shown alone', async ({ page }) => {
  await open(page);
  await find(page, 'amlodipine');
  const mark = page.getByRole('img', { name: 'On the PhilHealth YAKAP GAMOT list' });
  await expect(mark.first()).toBeVisible();
  await expect(mark.first()).toHaveText('GAMOT');
  await expect(mark.first()).toHaveAttribute('title', 'On the PhilHealth YAKAP GAMOT list');
  const plain = await total(page);
  await toggle(page, /^GAMOT only/);
  await expect.poll(() => total(page)).toBeLessThan(plain);
  const few = await total(page);
  expect(few).toBeGreaterThan(0);
  // Each one says so, in every view.
  for (let n = 0; n < 5; n++) await expect(cards(page).nth(n).getByRole('img', { name: /GAMOT/ })).toBeVisible();
  await view(page, isPhone(page) ? 'List' : 'Table');
  const rows = isPhone(page) ? cards(page) : page.locator('tbody tr');
  for (let n = 0; n < 5; n++) await expect(rows.nth(n).getByRole('img', { name: /GAMOT/ })).toBeVisible();
  // A combination is not one of its parts.
  await find(page, 'amlodipine losartan');
  await expect(page.getByText('No drugs found')).toBeVisible();
  await toggle(page, /^GAMOT only/);
  await expect.poll(() => total(page)).toBeGreaterThan(0);
  await expect(mark).toHaveCount(0);
  await page.getByRole('navigation').getByRole('link', { name: 'About' }).click();
  await page.getByRole('link', { name: 'Sources', exact: true }).click();
  await expect(page.getByText(/PhilHealth Circular No\. 2026-00\d\d, .*in effect since 1 \w+ 202\d/)).toBeVisible();
});

test.describe('without the GAMOT list', () => {
  // Its own copy of the list would answer in place of the network.
  test.use({ serviceWorkers: 'block' });
  test('the search works as before', async ({ page, context }) => {
    await context.route(/yakap.*packgz/, (route) => route.abort());
    await open(page);
    await find(page, 'amlodipine');
    await expect(chip(page, /^Rx only/)).toBeVisible();
    await expect(chip(page, /^GAMOT/)).toHaveCount(0);
    await expect(page.getByText('GAMOT')).toHaveCount(0);
  });
});

test('three badges leave room for the name on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.clock.setFixedTime(new Date(2026, 11, 25, 9));
  await open(page);
  await find(page, 'atenolol therabloc');
  const card = cards(page).filter({ hasText: 'Expiring soon' }).filter({ hasText: 'GAMOT' }).first();
  await expect(card).toBeVisible();
  expect((await card.getByText('Expiring soon').boundingBox())!.x).toBeGreaterThan(160);
  expect((await card.getByText('Atenolol', { exact: true }).first().boundingBox())!.height).toBeLessThan(30);
});
