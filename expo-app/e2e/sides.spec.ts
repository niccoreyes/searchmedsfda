/** The two sides of each document on phones, and what leads from one to the other. Made-up people only. */
import { expect, test as base, type Page } from '@playwright/test';

const test = base.extend<{ watched: string[] }>({
  watched: [
    async ({ page, context }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => {
        // Safari says this when a list measures itself once more in the next frame. Nothing is lost.
        if (!/ResizeObserver loop/.test(String(error))) problems.push(String(error));
      });
      await context.route('https://tx.fhirlab.net/**', (route) => route.fulfill({ status: 503, body: '' }));
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const isPhone = (page: Page) => page.viewportSize()!.width < 840;
const side = (page: Page, name: string) => page.getByRole('tab', { name: new RegExp(`^${name}`) });
const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) });
const drugs = (page: Page) => page.getByRole('searchbox', { name: 'Search drugs' });
const tests = (page: Page) => page.getByRole('searchbox', { name: 'Search tests' });
/** How far the longest visible list or form is scrolled. */
const scrolled = (page: Page) =>
  page.evaluate(() =>
    Math.max(0, ...[...document.querySelectorAll<HTMLElement>('*')].filter((d) => d.checkVisibility() && /auto|scroll/.test(getComputedStyle(d).overflowY)).map((d) => d.scrollTop)),
  );

async function find(page: Page, words: string) {
  await drugs(page).fill(words);
  await expect(page.getByText(/^[\d,]+ found$/)).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(`^Add to Rx:.*${words}`, 'i') }).first()).toBeVisible();
}

test('prices that load slowly do not move the medicines on the screen', async ({ page }) => {
  await page.route(/prices[^/]*\.packgz/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  await page.goto('/');
  await find(page, 'cetirizine');
  const names = () => page.getByRole('button', { name: /^Add to Rx/ }).evaluateAll((all) => all.slice(0, 5).map((button) => button.getAttribute('aria-label')));
  const first = await names();
  await page.waitForTimeout(1500);
  expect(await names()).toEqual(first);
});

test.describe('without the offline copy', () => {
  test.use({ serviceWorkers: 'block' });
  test('the GAMOT filter does not wait for prices that never come', async ({ page }) => {
    await page.route(/prices[^/]*\.packgz/, () => new Promise(() => {}));
    await page.goto('/');
    await find(page, 'losartan');
    await page.getByRole('checkbox', { name: /GAMOT/ }).check();
    await expect(page.getByRole('button', { name: /^Add to Rx:.*losartan/i }).first()).toBeVisible();
    await expect(page.getByText(/^[1-9][\d,]* found$/)).toBeVisible();
  });
});

test('an added medicine says so on its button, and a second tap takes it off', async ({ page }) => {
  await page.goto('/');
  await find(page, 'cetirizine');
  const add = page.getByRole('button', { name: /^Add to Rx/ }).first();
  const name = (await add.getAttribute('aria-label'))!.replace(/^Add to Rx:?\s*/, '');
  await add.click();
  await expect(tab(page, 'Rx')).toHaveAccessibleName('Rx, 1 medicine');
  const added = page.getByRole('button', { name: /^Added, take off Rx/ }).first();
  await expect(added).toContainText('Added');
  await expect(added).toHaveAccessibleName(`Added, take off Rx: ${name}`);
  // The second half of a double tap does not take it off again.
  await page.waitForTimeout(500);
  await added.click();
  await expect(page.getByRole('button', { name: /^Added, take off Rx/ })).toHaveCount(0);
});

test.describe('on phones', () => {
  test.beforeEach(({ page }) => test.skip(!isPhone(page), 'Wide screens show both sides'));

  test('the switch keeps the place of the list, and Back leaves it in one step', async ({ page }) => {
    await page.goto('/#about');
    await tab(page, 'Rx').click();
    await find(page, 'losartan');
    await page.getByRole('listitem').filter({ visible: true }).nth(3).evaluate((card) => {
      let box = card.parentElement!;
      while (!/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement!;
      box.scrollTop = 900;
    });
    await expect.poll(() => scrolled(page)).toBeGreaterThan(300);
    const place = await scrolled(page);
    for (let i = 0; i < 3; i++) {
      await side(page, 'Prescription').click();
      await expect(page.getByLabel('Patient name')).toBeVisible();
      await side(page, 'Medicines').click();
      await expect(drugs(page)).toHaveValue('losartan');
    }
    expect(Math.abs((await scrolled(page)) - place)).toBeLessThan(5);
    await page.goBack();
    await expect(page.getByText(/What the app does|About/).first()).toBeVisible();
    await expect(page).toHaveURL(/#about$/);
  });

  test('the form opens at the medicines after one was added', async ({ page }) => {
    await page.goto('/');
    await find(page, 'cetirizine');
    await page.getByRole('button', { name: /^Add to Rx/ }).first().click();
    await expect(side(page, 'Prescription')).toHaveAccessibleName('Prescription, 1 medicine');
    await side(page, 'Prescription').click();
    await expect(page.getByLabel('Sig 1', { exact: true })).toBeInViewport();
  });

  test('a lab test typed under medicines leads to the tests, and back again', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(/^6\d,\d{3} drugs/)).toBeVisible();
    await drugs(page).fill('sgpt');
    await page.getByRole('button', { name: /in lab tests/ }).click();
    await expect(tests(page)).toHaveValue('sgpt');
    await expect(page.getByRole('checkbox', { name: /^ALT/ }).first()).toBeVisible();
    await tests(page).fill('losartan');
    await page.getByRole('button', { name: /in medicines/ }).click();
    await expect(drugs(page)).toHaveValue('losartan');
    await expect(page.getByRole('button', { name: /^Add to Rx/ }).first()).toBeVisible();
  });

  test('a page turns between prescription and lab request when both have items', async ({ page }) => {
    await page.goto('/');
    await find(page, 'cetirizine');
    await page.getByRole('button', { name: /^Add to Rx/ }).first().click();
    await tab(page, 'Labs').click();
    await page.getByRole('checkbox', { name: /^CBC/ }).first().click();
    await side(page, 'Request').click();
    await page.getByRole('button', { name: 'View page' }).click();
    await expect(page.getByRole('main').getByText(/CBC/).filter({ visible: true }).first()).toBeVisible();
    await page.getByRole('radio', { name: 'Prescription' }).click();
    await expect(page.getByRole('main').getByText(/cetirizine/i).filter({ visible: true }).first()).toBeVisible();
    await page.goBack();
    await expect(side(page, 'Request')).toHaveAttribute('aria-selected', 'true');
  });
});

for (const width of [320, 600, 839]) {
  test(`nothing runs off the side at ${width} px`, async ({ page }) => {
    test.skip(isPhone(page), 'Same at every start size');
    await page.setViewportSize({ width, height: 800 });
    for (const route of ['search', 'rx', 'tests', 'labs', 'about']) {
      await page.goto(`/#${route}`);
      await expect(page.getByRole('navigation')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), route).toBeLessThanOrEqual(0);
    }
  });
}
