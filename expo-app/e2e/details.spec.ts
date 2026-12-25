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

test('prices come with provider, date and pack, and only when first asked for', async ({ page }) => {
  const packs: string[] = [];
  page.on('request', (request) => /prices[^/]*\.packgz/.test(request.url()) && packs.push(request.url()));
  await find(page, 'norvasc 5 mg');
  expect(packs).toHaveLength(0);
  await cards(page).filter({ hasText: /(?<![\d.])5 mg/ }).first().click({ position: { x: 80, y: 20 } });
  await expect(sheet(page)).toContainText(/Amlodipine/i);
  await expect(sheet(page).getByText('Prices change. Ask the pharmacy.')).toBeVisible();
  const own = sheet(page).getByRole('list', { name: 'This brand' }).getByRole('listitem');
  await expect(own.first()).toContainText(/₱[\d,]+\.\d\d per tablet/);
  await expect(own.first()).toContainText(/Read \d{1,2} \w{3} 20\d\d/);
  await expect(own.filter({ hasText: 'MedExpress' })).not.toHaveCount(0);
  await expect(own.filter({ hasText: 'South Star Drug' })).not.toHaveCount(0);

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
    await page.unroute(/prices[^/]*\.packgz/);
    await sheet(page).getByRole('button', { name: 'Try again' }).click();
    await expect(sheet(page).getByText('Prices change. Ask the pharmacy.')).toBeVisible();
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
