import { expect, test, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(({ page }) => page.route('https://tx.fhirlab.net/**', (route) => route.abort()));

const tour = (page: Page) => page.getByRole('dialog', { name: 'A short tour' });
const TITLES = ['Find a medicine', 'Write the directions your way', 'Sign once', 'Keep patients behind a lock', 'Make a backup'];

test('the tour comes once, has five steps, and opens again from About', async ({ page }) => {
  await page.goto('/');
  for (const [i, title] of TITLES.entries()) {
    await expect(tour(page).getByRole('heading', { name: title })).toBeVisible();
    await expect(tour(page).getByText(`Step ${i + 1} of 5`)).toBeVisible();
    if (i === 1) {
      await tour(page).getByRole('button', { name: 'Back' }).click();
      await expect(tour(page).getByRole('heading', { name: TITLES[0]! })).toBeVisible();
      await tour(page).getByRole('button', { name: 'Next' }).click();
    }
    await tour(page).getByRole('button', { name: i === 4 ? 'Start' : 'Next' }).click();
  }
  await expect(tour(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(/^6\d,\d{3} drugs/)).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Take the tour' })).toHaveCount(0);

  await page.goto('/#about');
  await page.getByRole('button', { name: 'Take the short tour' }).click();
  await expect(tour(page).getByRole('heading', { name: TITLES[0]! })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tour(page)).toHaveCount(0);
});

test('skipped at the first step, it does not come back', async ({ page }) => {
  await page.goto('/');
  await tour(page).getByRole('button', { name: 'Skip the tour' }).click();
  await expect(tour(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(/^6\d,\d{3} drugs/)).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
});

test('whoever used the app before is only asked, and can say no for good', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('rx-expo-voice-names', 'off'));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Take the tour' })).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'No tour' }).click();
  await page.reload();
  await expect(page.getByText(/^6\d,\d{3} drugs/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Take the tour' })).toHaveCount(0);
});

test('whoever comes for another screen is not stopped', async ({ page }) => {
  await page.goto('/#about');
  await expect(page.getByRole('button', { name: 'Take the short tour' })).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
});

test('fits a phone with letters twice the size, also with less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const heading = tour(page).getByRole('heading', { name: TITLES[0]! });
  const size = () => heading.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  const before = await size();
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  expect(await size()).toBeCloseTo(before * 2, 0);
  for (const [i, title] of TITLES.entries()) {
    await expect(tour(page).getByRole('heading', { name: title })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const next = tour(page).getByRole('button', { name: i === 4 ? 'Start' : 'Next' });
    await expect(next).toBeInViewport({ ratio: 1 });
    await next.click();
  }
});

const GOAL = { title: 'Store fees', url: 'https://ko-fi.com/niccoreyes/goal?g=3', percent: 7, target: 500, currency: 'USD', asOf: new Date().toISOString().slice(0, 10) };
const FILE = { goals: [{ ...GOAL, apps: ['rxbuilder'], active: true }] };

test('the website has the support card, reads the goal from its own address and never asks Ko-fi', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.route('**/support.json', (route) => route.fulfill({ json: FILE }));
  await page.goto('/#about');
  await expect(page.getByRole('button', { name: 'Support on Ko-fi, opens a new tab' })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: GOAL.title })).toBeVisible();
  const file = asked.filter((url) => url.endsWith('/support.json'));
  expect(file).toEqual([new URL('/support.json', page.url()).href]);
  expect(asked.filter((url) => /ko-fi\.com/.test(url))).toEqual([]);
});

test('after enough finished work the website reminds once, without offering a notification', async ({ page }) => {
  await page.route('**/support.json', (route) => route.fulfill({ json: FILE }));
  const rx = { id: 'a', patientId: 'b', patientName: 'Maria Santos', doctorName: 'Sample Doctor, MD', items: [{ key: 'm0', reg: '', generic: 'Paracetamol', brand: '', strength: '500 mg', form: 'tab', quantity: '10', sig: 'Take 1 tab' }] };
  await page.addInitScript(
    ([draft, note]) => {
      if (localStorage.getItem('rx-expo-draft')) return;
      localStorage.setItem('rx-expo-draft', draft!);
      localStorage.setItem('rx-expo-support', note!);
    },
    [JSON.stringify({ rx, changed: Date.now() }), JSON.stringify({ finished: ['w', 'x', 'y', 'z'], days: ['2026-01-01', '2026-01-02', '2026-01-03'] })],
  );
  await page.goto('/#page');
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await page.getByRole('button', { name: 'Print anyway' }).click();
  await expect(page.getByText('One developer keeps Rx Builder going. Can you help?')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Notify me monthly' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Don’t remind me' }).click();
  await page.goto('/#about');
  await expect(page.getByRole('checkbox', { name: /^Remind me now and then/ })).not.toBeChecked();
});
