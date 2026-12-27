import { expect, test, type Page } from '@playwright/test';

// The only tests with movement on.
test.use({ contextOptions: { reducedMotion: 'no-preference' } });

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const row = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
/** Where the left edge of an element is now. */
const left = async (page: Page, name: string) => (await heading(page, name).boundingBox())!.x;

test('a row opens its screen, which comes to rest, and Back returns to the menu', async ({ page }) => {
  await page.goto('/#about');
  await expect(heading(page, 'About Rx Builder')).toBeVisible();
  const menu = await left(page, 'About Rx Builder');
  await row(page, 'Limits').click();
  await expect(heading(page, 'Limits')).toBeVisible();
  // It comes to rest at the same edge the menu had, and the menu below is taken away.
  await expect.poll(() => heading(page, 'About Rx Builder').count()).toBe(0);
  // A button's edge stands 14 before the words.
  await expect.poll(async () => (await page.getByRole('button', { name: 'Back to About' }).boundingBox())!.x).toBe(menu - 14);
  await page.getByRole('button', { name: 'Back to About' }).click();
  await expect.poll(() => left(page, 'About Rx Builder')).toBe(menu);
});

test('quick steps leave one screen, in its place, and what was typed stays', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('searchbox', { name: 'Search drugs' });
  await search.fill('losartan');
  const at = (await search.boundingBox())!;
  for (const hash of ['about', 'about-help', 'about', 'search', 'about-sources', 'search']) {
    await page.evaluate((to) => (location.hash = to), hash);
    await page.waitForTimeout(60);
  }
  await expect(page.getByText(/^(Sources|About Rx Builder)$/).filter({ visible: true })).toHaveCount(0);
  await expect(search).toHaveValue('losartan');
  await expect.poll(async () => (await search.boundingBox())!.x).toBe(at.x);
});
