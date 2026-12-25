import { expect, test, type Page } from '@playwright/test';

// In WebKit, requests from a page with an offline worker cannot be answered by the test.
test.use({ serviceWorkers: 'block' });

const cors = { 'Access-Control-Allow-Origin': '*' };
const sig = (page: Page) => page.getByLabel('Sig 1', { exact: true });
const suggestions = (page: Page) => page.getByRole('group', { name: 'Suggestions for sig 1' });

async function start(page: Page, answer: 'bid' | 'down') {
  const asked: string[] = [];
  await page.context().route('https://tx.fhirlab.net/**', (route) => {
    const url = decodeURIComponent(route.request().url().replaceAll('+', ' '));
    if (!url.includes('$expand')) return route.fulfill({ json: { resourceType: 'CodeSystem', version: '2026.12.10.0810', count: 65476 }, headers: cors });
    asked.push(url);
    if (answer === 'down') return route.fulfill({ status: 503, headers: cors });
    const contains = url.includes('ecl/<<307430002') && url.includes('"bid"') ? [{ display: 'Twice a day', designation: [{ value: 'BID - twice a day' }] }] : [];
    return route.fulfill({ json: { resourceType: 'ValueSet', expansion: { contains } }, headers: cors });
  });
  await page.goto('/#rx');
  await page.getByLabel('Patient name', { exact: true }).fill('Maria Santos');
  await page.getByRole('button', { name: 'Custom medicine, not in the list' }).click();
  await page.getByLabel('Generic name 1', { exact: true }).fill('Amlodipine');
  return asked;
}

test('shorthand gets a chip, which fills the sig and can be undone', async ({ page }) => {
  const asked = await start(page, 'bid');
  await sig(page).fill('BID');
  const use = suggestions(page).getByRole('button', { name: 'Use: Twice a day' });
  await expect(use).toBeVisible();
  await expect(sig(page)).toHaveValue('BID');
  await use.click();
  await expect(sig(page)).toHaveValue('Twice a day');
  await suggestions(page).getByRole('button', { name: 'Back to “BID”' }).click();
  await expect(sig(page)).toHaveValue('BID');

  await sig(page).fill('bid');
  await expect(use).toBeVisible();
  await sig(page).press('Enter');
  await expect(sig(page)).toHaveValue('Twice a day');

  await sig(page).fill('sa umaga');
  await page.waitForTimeout(1000);
  await expect(suggestions(page).getByRole('button')).toHaveCount(0);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.join()).not.toMatch(/maria|santos/i);
});

test('without the server nothing shows and the sig stays as typed', async ({ page }) => {
  const logged: string[] = [];
  page.on('console', (message) => message.text().includes('Sig suggestions') && logged.push(message.text()));
  await start(page, 'down');
  await sig(page).fill('1 tab bid');
  await expect.poll(() => logged.length).toBeGreaterThan(0);
  expect(logged[0]).toContain('503');
  expect(logged[0]).not.toContain('bid');
  await expect(suggestions(page).getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(sig(page)).toHaveValue('1 tab bid');
});
