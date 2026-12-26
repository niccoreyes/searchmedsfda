import { expect, test } from '@playwright/test';

test('sigs are read and abbreviations looked up without a connection, after one visit', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit cannot be taken offline here');
  await context.route('https://tx.fhirlab.net/**', (route) => route.abort());
  await page.goto('/#rx');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Custom medicine, not in the list' }).click();
  await page.getByLabel('Form 1', { exact: true }).fill('Tablet');
  await page.getByLabel('Sig 1', { exact: true }).fill('1 tab bid pc x 7 days for RA');
  const suggestions = page.getByRole('group', { name: 'Suggestions for sig 1' });
  await expect(suggestions.getByRole('button', { name: 'Use: 1 tablet twice a day after meals for 7 days for RA' })).toBeVisible();
  await suggestions.getByRole('button', { name: 'RA is rheumatoid arthritis', exact: true }).click();
  await suggestions.getByRole('button', { name: 'Use: 1 tablet twice a day after meals for 7 days for rheumatoid arthritis' }).click();
  await expect(page.getByLabel('Sig 1', { exact: true })).toHaveValue('1 tablet twice a day after meals for 7 days for rheumatoid arthritis');
});
