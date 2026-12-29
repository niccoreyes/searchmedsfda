import { expect, test } from '@playwright/test';

test('the policy and the support page are pages of their own, also once the app is kept for offline use', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const seen = async () => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible();
    await expect(page.getByText('Effective: 29 December 2026 · Contact: 3D Shed PH')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('link', { name: 'Support' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Support' })).toBeVisible();
    await expect(page.getByText('Please do not email patient details.')).toBeVisible();
    await expect(page.getByRole('link', { name: /@/ })).toHaveAttribute('href', /^mailto:/);
  };
  await seen();
  expect(errors).toEqual([]);
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await seen();
  if (test.info().project.name.startsWith('webkit')) return;
  await context.setOffline(true);
  await seen();
});

test('About opens the whole policy inside the app', async ({ page }) => {
  await page.goto('/#about-privacy');
  await page.getByRole('button', { name: 'Privacy policy' }).click();
  const sheet = page.getByRole('dialog', { name: 'Privacy policy' });
  await expect(sheet.getByText('We do not know how long FHIRLab and CSIRO keep the requests they get', { exact: false })).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'This policy on the website' })).toHaveAttribute('href', 'https://rxbuilder.vercel.app/privacy');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await page.goto('/#about-app');
  await expect(page.getByRole('link', { name: 'Support' })).toHaveAttribute('href', 'https://rxbuilder.vercel.app/support');
});

test('a licence opens at its start, also from the end of the list', async ({ page }) => {
  await page.goto('/#about');
  await page.getByRole('button', { name: 'Licences' }).click();
  const sheet = page.getByRole('dialog', { name: 'Licences' });
  await sheet.getByRole('button', { name: 'Zstandard' }).click();
  await sheet.getByRole('button', { name: 'All licences' }).click();
  await sheet.getByRole('button', { name: 'Apache License 2.0' }).scrollIntoViewIfNeeded();
  await sheet.getByRole('button', { name: 'Apache License 2.0' }).click();
  await expect(sheet.getByRole('heading', { name: 'Apache License 2.0' })).toBeInViewport();
});
