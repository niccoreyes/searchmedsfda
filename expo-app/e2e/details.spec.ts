/** The details sheet of a medicine, with the prices that ship with the app. */
import { expect, test as base, type Page } from '@playwright/test';

const test = base.extend<{ watched: void }>({
  watched: [
    async ({ page, context }, use) => {
      const problems: string[] = [];
      const outside: string[] = [];
      page.on('pageerror', (error) => {
        // Safari says the first when a list measures itself once more in the next frame; the second is a blocked offline worker.
        if (!/ResizeObserver loop|addEventListener/.test(String(error))) problems.push(String(error));
      });
      page.on('request', (request) => {
        if (/^https?:/.test(request.url()) && !/^http:\/\/localhost|^https:\/\/tx\.fhirlab\.net\//.test(request.url())) outside.push(request.url());
      });
      await context.route('https://tx.fhirlab.net/**', (route) => route.fulfill({ status: 503, body: '' }));
      await use();
      expect(problems).toEqual([]);
      expect(outside).toEqual([]);
    },
    { auto: true },
  ],
});

const wide = (page: Page) => page.viewportSize()!.width >= 840;
const cards = (page: Page) => page.getByRole('listitem');
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Medicine details' });
/** Until a bounced tap is over. */
const settle = (page: Page) => page.waitForTimeout(450);

async function find(page: Page, words: string) {
  await page.goto('/');
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill(words);
  await expect(page.getByText(/^[\d,]+ found$/)).toBeVisible();
  await expect(cards(page).first()).toBeVisible();
}

test('a card says what that brand costs, and its details the provider, date and pack of every price', async ({ page }) => {
  await find(page, 'norvasc 5 mg');
  const card = cards(page).filter({ hasText: /(?<![\d.])5 mg/ }).first();
  const price = card.getByText(/^₱[\d.]+(–₱[\d.]+)? per tablet/);
  await expect(price).toBeVisible();
  const [low, high = low] = [...(await price.innerText()).matchAll(/₱([\d.]+)/g)].map(([, amount]) => Number(amount));
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-price.png` });
  await card.click({ position: { x: 80, y: 20 } });
  await expect(sheet(page)).toContainText(/Amlodipine/i);
  await expect(sheet(page).getByText('Prices change. Ask the pharmacy.')).toBeVisible();
  const own = sheet(page).getByRole('list', { name: 'This brand' }).getByRole('listitem');
  await expect(own.first()).toContainText(/₱[\d,]+\.\d\d per tablet/);
  await expect(own.first()).toContainText(/Read \d{1,2} \w{3} 20\d\d/);
  await expect(own.filter({ hasText: 'MedExpress' })).not.toHaveCount(0);
  await expect(own.filter({ hasText: 'South Star Drug' })).not.toHaveCount(0);

  const asked = (await own.allInnerTexts()).flatMap((text) => /₱([\d,.]+) per tablet/.exec(text)?.[1] ?? []).map(Number);
  expect([Math.min(...asked), Math.max(...asked)]).toEqual([low, high]);

  const others = sheet(page).getByRole('list', { name: /other brands/ }).getByRole('listitem');
  await expect(others).toHaveCount(6);
  await settle(page);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-details.png` });
  await sheet(page).getByRole('button', { name: /^Show all/ }).click();
  const units = (await others.allInnerTexts()).flatMap((text) => /₱([\d,.]+) per tablet/.exec(text)?.[1] ?? []).map((price) => Number(price.replaceAll(',', '')));
  expect(units.length).toBeGreaterThan(6);
  expect(units).toEqual([...units].sort((a, b) => a - b));
  await expect(sheet(page).getByText('Registration', { exact: true }).first()).toBeAttached();
  await expect(sheet(page).getByText('Valid until')).toBeAttached();
  await expect(sheet(page).getByRole('link')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a medicine without a price of its own says none on its card, not that of another brand', async ({ page }) => {
  await find(page, 'losartan 50');
  const priced = cards(page).filter({ hasText: '₱' });
  await expect(priced).not.toHaveCount(0);
  const unnamed = cards(page).filter({ hasNotText: '₱' }).first();
  await unnamed.getByRole('button', { name: /^Details and prices/ }).click();
  await expect(sheet(page).getByRole('list', { name: 'This brand' })).toHaveCount(0);
  await expect(sheet(page).getByRole('list', { name: /all brands|other brands/ })).toBeVisible();
});

test('the ceiling of the government stands apart', async ({ page }) => {
  await find(page, 'twynsta 80 mg');
  await cards(page).first().getByRole('button', { name: /^Details and prices/ }).click();
  const ceiling = sheet(page).getByRole('list', { name: 'Highest price the government allows' });
  await expect(ceiling).toContainText(/Maximum retail price, EO 1/);
});

test('says plainly when there is no price', async ({ page }) => {
  await find(page, 'rabies vaccine');
  await cards(page).first().getByRole('button', { name: /^Details and prices/ }).click();
  await expect(sheet(page).getByText(/^No price found for this medicine and strength at .* or /)).toBeVisible();
  await expect(sheet(page).getByRole('list')).toHaveCount(0);
});

test('a double tap on a card adds nothing and leaves the sheet open', async ({ page }) => {
  await find(page, 'norvasc');
  const box = (await cards(page).first().boundingBox())!;
  // Once near the top, where the scrim is, and once low, where the button of the sheet comes up.
  for (const y of [box.y + 20, page.viewportSize()!.height - 40]) {
    if (y > box.y + 20) {
      const low = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('[role=listitem]') != null, [box.x + 60, y]);
      if (!low) continue;
    }
    await page.mouse.click(box.x + 60, y);
    await page.mouse.click(box.x + 60, y);
    await expect(sheet(page)).toBeVisible();
    await settle(page);
    await expect(sheet(page).getByRole('button', { name: /^Add to Rx/ })).toBeVisible();
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    await expect(sheet(page)).toHaveCount(0);
    await settle(page);
  }
  await expect(page.getByRole('button', { name: /^Added/ })).toHaveCount(0);
});

test('a double tap on Add adds once and opens nothing', async ({ page }) => {
  await find(page, 'norvasc');
  await page.getByRole('button', { name: /^Add to Rx/ }).first().dblclick();
  await settle(page);
  await expect(page.getByRole('button', { name: /^Added/ })).toHaveCount(1);
  await expect(sheet(page)).toHaveCount(0);
});

test('works from the keyboard: opens, adds, closes, and gives the focus back', async ({ page }) => {
  await find(page, 'norvasc');
  const button = cards(page).first().getByRole('button', { name: /^Details and prices/ });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(sheet(page)).toBeVisible();
  await settle(page);
  const add = sheet(page).getByRole('button', { name: /^Add to Rx/ });
  await add.focus();
  await page.keyboard.press('Enter');
  await expect(sheet(page).getByRole('button', { name: /^Added, take off Rx/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(cards(page).first().getByRole('button', { name: /^Added/ })).toBeVisible();
});

test('the table and the sortable list open it too', async ({ page }) => {
  await find(page, 'norvasc');
  await page.getByRole('radio', { name: wide(page) ? 'Table' : 'List' }).click({ force: true });
  if (wide(page)) {
    await page.locator('tbody tr').first().locator('td').first().click();
  } else {
    await expect(page.getByLabel('Sort by')).toBeVisible();
    await cards(page).first().click({ position: { x: 60, y: 20 } });
  }
  await expect(sheet(page)).toBeVisible();
  await settle(page);
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await settle(page);
  await page.getByRole('button', { name: /^Details and prices/ }).first().click();
  await expect(sheet(page)).toBeVisible();
});

test('a medicine on the form opens it, also after it was reworded', async ({ page }) => {
  await find(page, 'norvasc');
  await page.getByRole('button', { name: /^Add to Rx/ }).first().click();
  if (!wide(page)) await page.getByRole('tab', { name: /^Prescription/ }).click();
  await page.getByRole('button', { name: 'Details and prices of medicine 1' }).click();
  await expect(sheet(page).getByText('Valid until')).toBeVisible();
  await expect(sheet(page).getByRole('list', { name: 'This brand' })).toBeVisible();
  await settle(page);
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: /^Edit name and strength/ }).click();
  await page.getByLabel('Strength 1', { exact: true }).fill('123 mg');
  await settle(page);
  await page.getByRole('button', { name: 'Details and prices of medicine 1' }).click();
  await expect(sheet(page).getByText(/Not in the list of medicines as written here/)).toBeVisible();
  await expect(sheet(page).getByText(/^No price found/)).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: /^Add to Rx/ })).toHaveCount(0);
});

test.describe('without the offline copy', () => {
  test.use({ serviceWorkers: 'block' });
  test('prices that cannot be read can be asked for again', async ({ page }) => {
    await page.route(/prices[^/]*\.packgz/, (route) => route.abort());
    await find(page, 'norvasc');
    await page.getByRole('button', { name: /^Details and prices/ }).first().click();
    await expect(sheet(page).getByText('The prices could not be read.')).toBeVisible();
    await settle(page);
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    for (let i = 0; i < 2; i++) await page.getByRole('button', { name: /^Compare: / }).first().click();
    await page.getByRole('button', { name: 'Compare 2 medicines' }).click();
    const side = page.getByRole('dialog', { name: 'Compare medicines' });
    await expect(side.getByText('The prices could not be read.')).toBeVisible();
    await page.unroute(/prices[^/]*\.packgz/);
    await side.getByRole('button', { name: 'Try again' }).click();
    await expect(side.getByRole('row').filter({ hasText: 'Price of this product' })).toContainText('₱');
    await side.getByRole('button', { name: 'Close' }).click();
    // The search knows them too.
    await page.getByRole('searchbox', { name: 'Search drugs' }).fill('amlodipine');
    await page.getByRole('checkbox', { name: /price/i }).check();
    await expect(cards(page).first()).toContainText('₱');
  });
});

test('prices work without a connection after one visit', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit cannot be taken offline here');
  await find(page, 'norvasc');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('norvasc');
  await page.getByRole('button', { name: /^Details and prices/ }).first().click();
  await expect(sheet(page).getByText('Prices change. Ask the pharmacy.')).toBeVisible();
});

for (const width of [320, 390, 1280]) {
  test(`nothing runs off the side at ${width} px, also in dark colours with large text`, async ({ page }) => {
    test.skip(!wide(page), 'Same at every start size');
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await find(page, 'norvasc 5 mg');
    await page.addStyleTag({ content: 'html { font-size: 150% }' });
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-cards-${width}-large-dark.png` });
    await page.getByRole('button', { name: /^Details and prices/ }).first().click();
    await expect(sheet(page).getByRole('list', { name: 'This brand' })).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-details-${width}-large-dark.png` });
    expect(await sheet(page).evaluate((box) => [...box.querySelectorAll('*')].every((el) => el.getBoundingClientRect().right <= box.getBoundingClientRect().right + 1))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

const each = async (page: Page) => (await cards(page).allInnerTexts()).map((text) => Number(/₱([\d,]+\.\d\d)[^\n]* per tablet/.exec(text)?.[1]?.replaceAll(',', '') ?? NaN));

test('lowest price first, on cards, in the list and in the table', async ({ page }) => {
  await find(page, 'amlodipine 5 mg');
  const chip = page.getByRole('checkbox', { name: 'Lowest price first' });
  await chip.click();
  await expect(page.getByText(/Medicines without a known price come last/)).toBeVisible();
  await expect.poll(async () => {
    const prices = (await each(page)).slice(0, 5);
    return prices.length === 5 && prices.every((price, at) => price > 0 && (!at || prices[at - 1]! <= price));
  }).toBe(true);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-lowest.png` });
  await page.getByRole('radio', { name: wide(page) ? 'Table' : 'List' }).click();
  if (page.viewportSize()!.width >= 600) {
    const header = page.getByRole('columnheader', { name: 'Price' });
    await expect(header).toHaveAttribute('aria-sort', 'ascending');
    await header.getByRole('button').click();
    await expect(header).toHaveAttribute('aria-sort', 'descending');
  } else await expect(page.getByLabel('Sort by')).toHaveValue('price');
});

test('medicines from different searches stand side by side, with the lowest price marked', async ({ page }) => {
  await find(page, 'norvasc 5 mg');
  const compare = page.getByRole('button', { name: /^Compare: / });
  const tray = page.getByRole('group', { name: 'Medicines to compare' });
  await expect(tray).toHaveCount(0);
  await compare.first().click();
  await expect(tray).toContainText('1 picked. Pick another to compare.');
  await expect(tray.getByRole('button', { name: 'Compare 1 medicines' })).toBeDisabled();
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('amlodipine 5 mg');
  await expect(cards(page).first()).not.toContainText('Norvasc');
  await expect(page.getByText(/^[\d,]+ found$/)).toBeVisible();
  await compare.first().click();
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-compare-tray.png` });
  await tray.getByRole('button', { name: 'Compare 2 medicines' }).click();
  const side = page.getByRole('dialog', { name: 'Compare medicines' });
  await expect(side.getByRole('columnheader')).toHaveCount(2);
  const price = side.getByRole('row').filter({ hasText: 'Price of this product' }).getByRole('cell');
  await expect(price).toHaveText([/₱.*per tablet/, /₱.*per tablet.*Lowest/]);
  await settle(page);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-compare.png` });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(await fits()).toBe(true);
  // The rows are not cut off: all of them can be scrolled to.
  expect(await side.getByRole('table').evaluate((table) => table.parentElement!.parentElement!.clientHeight >= table.clientHeight)).toBe(true);
  await side.getByRole('button', { name: /^Add to Rx/ }).last().click();
  await expect(side.getByRole('button', { name: /^Added/ })).toHaveCount(1);
  await side.getByRole('button', { name: /^Take out/ }).first().click();
  await expect(side).toHaveCount(0);
  await tray.getByRole('button', { name: /^Clear/ }).click();
  await expect(tray).toHaveCount(0);
});

test('four at most are compared, and the details pick one too', async ({ page }) => {
  await find(page, 'losartan 50');
  await cards(page).first().getByRole('button', { name: /^Details and prices/ }).click();
  await sheet(page).getByRole('button', { name: /^Compare: / }).click();
  await expect(sheet(page).getByRole('button', { name: /^Comparing/ })).toBeVisible();
  await settle(page);
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: /^Compare: / }).first().click();
  await expect(page.getByText('4 medicines can be compared at a time. Take one out first.')).toBeVisible();
  await page.getByRole('button', { name: 'Compare 4 medicines' }).click();
  await expect(page.getByRole('dialog', { name: 'Compare medicines' }).getByRole('columnheader')).toHaveCount(4);
  await settle(page);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-compare-four.png` });
});

test('the price range of a generic, by strength and form and by manufacturer', async ({ page }) => {
  await find(page, 'amlodipine');
  const line = page.getByRole('button', { name: /^Price range of Amlodipine: ₱[\d.]+–₱[\d.]+ per tablet/ });
  await expect(line).toBeVisible();
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-range-line.png` });
  await line.click();
  const range = page.getByRole('dialog', { name: 'Amlodipine prices' });
  const five = range.getByRole('list', { name: 'Tablet' }).getByRole('button', { name: /^5 mg Tablet, ₱/ });
  await expect(five).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-range-forms.png` });
  await five.click();
  const makers = range.getByRole('list', { name: /^Manufacturers/ }).getByRole('listitem');
  await expect(makers.filter({ hasText: 'Norvasc' })).toContainText(/₱[\d.]+/);
  const lows = (await makers.allInnerTexts()).map((text) => Number(/₱([\d.]+)/.exec(text)![1]));
  expect(lows.length).toBeGreaterThan(5);
  expect(lows).toEqual([...lows].sort((a, b) => a - b));
  await settle(page);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-range-makers.png` });
  expect(await range.evaluate((dialog) => [...dialog.querySelectorAll('*')].every((element) => element.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
  await range.getByRole('button', { name: 'Close' }).click();
  await expect(range).toHaveCount(0);
  await expect(line).toBeVisible();

  // A typed strength is what the line and the sheet are about.
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('amlodipine 10 mg');
  await page.getByRole('button', { name: /^Price range of Amlodipine 10 mg: / }).click();
  await expect(range.getByLabel('Strength and form').last()).toBeVisible();
  await expect(makers.first()).toBeVisible();
});

test('a search about no one generic has no price range', async ({ page }) => {
  await find(page, 'vitamin');
  await expect(cards(page).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Price range of/ })).toHaveCount(0);
});
