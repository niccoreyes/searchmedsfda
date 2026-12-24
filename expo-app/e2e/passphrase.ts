import { expect, type Page } from '@playwright/test';

export const PASSPHRASE = 'sample words for testing';

/** Answers the first Save, which asks for a new passphrase. */
export async function setPassphrase(page: Page, passphrase = PASSPHRASE) {
  const sheet = page.getByRole('dialog', { name: 'Protect saved patients' });
  await sheet.getByLabel('Passphrase', { exact: true }).fill(passphrase);
  await sheet.getByLabel('Passphrase again', { exact: true }).fill(passphrase);
  await sheet.getByRole('button', { name: /^Set passphrase/ }).click();
  await expect(sheet).toBeHidden();
}

export async function unlock(page: Page, passphrase = PASSPHRASE) {
  const sheet = page.getByRole('dialog', { name: 'Unlock saved patients' });
  await sheet.getByLabel('Passphrase', { exact: true }).fill(passphrase);
  await sheet.getByRole('button', { name: /^Unlock/ }).click();
  await expect(sheet).toBeHidden();
}
