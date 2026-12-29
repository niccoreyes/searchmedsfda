import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';

import { fromMenu, setPassphrase, unlock } from './passphrase';

const OWN = 'four dogs walk home';
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name });
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-backup-${name}.png` });

async function save(page: Page, name: string, medicine: string, first: boolean) {
  await page.goto('/#rx');
  await field(page, 'Patient name').fill(name);
  await button(page, 'Custom medicine, not in the list').click();
  await field(page, 'Generic name 1').fill(medicine);
  await button(page, 'Save').click();
  if (first) await setPassphrase(page);
  await expect(page.getByText(`Saved on this device. ${name}, 1 medicine.`)).toBeVisible();
}
const toSaved = async (page: Page) => {
  await page.goto('/#saved');
  await expect(page.getByRole('heading', { name: 'Saved patients', exact: true })).toBeVisible();
};

async function backUp(page: Page) {
  const sheet = dialog(page, 'Backup');
  // Filled in the moment the sheet opens, the first field can lose the text again.
  await expect(async () => {
    for (const name of ['Backup passphrase', 'Backup passphrase again']) await sheet.getByLabel(name, { exact: true }).fill(OWN);
    for (const name of ['Backup passphrase', 'Backup passphrase again']) await expect(sheet.getByLabel(name, { exact: true })).toHaveValue(OWN, { timeout: 500 });
  }).toPass();
  await sheet.getByRole('button', { name: 'Make backup' }).click();
  const download = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Save file' }).click();
  const file = await download;
  await expect(sheet).toBeHidden();
  return { name: file.suggestedFilename(), buffer: readFileSync(await file.path()) };
}
async function choose(page: Page, file: { name: string; buffer: Buffer }) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^Choose (backup|another) file$/ }).click();
  await (await chooser).setFiles({ ...file, mimeType: 'application/octet-stream' });
  // Until it is read, the field still belongs to the file before.
  await page.waitForTimeout(400);
}
async function openIt(page: Page, passphrase = OWN) {
  await page.getByLabel('Passphrase of the backup', { exact: true }).fill(passphrase);
  await button(page, 'Open backup').click();
}

test('a backup made in one browser brings the patients to another, and changes nothing until asked', async ({ page, browser }) => {
  await save(page, 'María Niña Dela Peña', 'Zinc oxide', true);
  await page.reload();
  await toSaved(page);
  await unlock(page);
  await expect(page.getByText('No backup yet')).toBeVisible();
  await shot(page, 'reminder');
  await button(page, 'Back up').click();
  await expect(dialog(page, 'Backup')).toBeVisible();
  await shot(page, 'sheet');
  const file = await backUp(page);
  expect(file.name).toMatch(/^Rx Builder backup \d{4}-\d\d-\d\d\.rxbackup$/);
  expect(file.buffer.toString('latin1')).not.toMatch(/Dela|Zinc|Patient/);
  await expect(page.getByText('No backup yet')).toHaveCount(0);
  await button(page, 'More about saved patients').click();
  await expect(dialog(page, 'Saved patients').getByText(/^Last backup: /)).toBeVisible();
  await shot(page, 'menu');
  await button(page, 'Close').click();

  const context = await browser.newContext(test.info().project.use);
  const other = await context.newPage();
  await toSaved(other);
  await button(other, 'Restore a backup').click();
  await setPassphrase(other, 'another device altogether');
  const sheet = dialog(other, 'Restore a backup');
  await expect(sheet).toBeVisible();

  await choose(other, { name: 'list.csv', buffer: Buffer.from('Name,Age\nAna,3\n') });
  await expect(sheet.getByText('This is not a backup from Rx Builder. Nothing was changed.')).toBeVisible();
  const cut = file.buffer.subarray(0, file.buffer.length - 10);
  await choose(other, { name: 'cut.rxbackup', buffer: cut });
  await openIt(other);
  await expect(sheet.getByText('This backup is damaged or incomplete. Nothing was changed.')).toBeVisible();
  await choose(other, file);
  await openIt(other, 'not the passphrase');
  await expect(sheet.getByText('That passphrase does not open this backup. Nothing was changed.')).toBeVisible();
  await shot(other, 'wrong');
  await openIt(other);
  await expect(sheet.getByText(/with 1 patient and 1 prescription or lab request\./)).toBeVisible();
  await shot(other, 'found');
  // Looking changes nothing.
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(other.getByText('Nothing saved yet')).toBeVisible();

  await button(other, 'Restore a backup').click();
  await choose(other, file);
  await openIt(other);
  await sheet.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(other.getByText('Restored. 1 patient and 1 prescription or lab request added.')).toBeVisible();
  await expect(other.getByText('María Niña Dela Peña').first()).toBeVisible();

  await fromMenu(other, 'Backup and restore');
  await dialog(other, 'Backup').getByRole('radio', { name: 'Restore' }).click();
  await choose(other, file);
  await openIt(other);
  await expect(other.getByText('There is nothing to restore: all of it is here already.')).toBeVisible();
  await context.close();
});

test('an export says it is not encrypted, asks first, and leaves the signature out', async ({ page }) => {
  await save(page, 'Ana Reyes', 'Zinc oxide', true);
  await toSaved(page);
  await fromMenu(page, 'Backup and restore');
  await button(page, 'Export for another system').click();
  const sheet = dialog(page, 'Export for another system');
  await expect(sheet.getByText(/This file is not encrypted/)).toBeVisible();
  await shot(page, 'export');
  let downloads = 0;
  page.on('download', () => downloads++);
  await sheet.getByRole('button', { name: 'Export without encryption' }).click();
  const question = page.getByRole('alertdialog').or(dialog(page, 'Export without encryption?'));
  await question.first().getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet.getByRole('button', { name: 'Save file' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Export without encryption' }).click();
  await question.first().getByRole('button', { name: 'Export without encryption' }).click();
  const download = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Save file' }).click();
  const files = unzipSync(readFileSync(await (await download).path()));
  expect(downloads).toBe(1);
  expect(Object.keys(files).sort()).toEqual(['MedicationRequest.ndjson', 'Patient.ndjson', 'README.txt', 'manifest.json']);
  expect(strFromU8(files['Patient.ndjson']!)).toContain('Ana Reyes');
  expect(Object.values(files).map((file) => strFromU8(file)).join('')).not.toContain('valueSignature');
  // It is not a backup, so the reminder stays.
  await expect(page.getByText('No backup yet')).toBeVisible();
  await button(page, 'Not now: remind me in 30 days').click();
  // It takes no room any more, and the menu still says it.
  await expect(page.getByText('No backup yet')).toHaveCount(0);
  await button(page, 'More about saved patients').click();
  await expect(dialog(page, 'Saved patients').getByText('No backup yet')).toBeVisible();
});

test('locking closes an opened backup, and the newer version stays', async ({ page }) => {
  await save(page, 'Ben Ong', 'Zinc oxide', true);
  await toSaved(page);
  await fromMenu(page, 'Backup and restore');
  const file = await backUp(page);
  await fromMenu(page, 'Delete all saved patients');
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.getByText('Nothing saved yet')).toBeVisible();
  await button(page, 'Restore a backup').click();
  await choose(page, file);
  await openIt(page);
  await expect(page.getByText(/with 1 patient/)).toBeVisible();
  const second = await page.context().newPage();
  await second.goto('/#saved');
  await page.evaluate(() => new BroadcastChannel('rx-expo-vault').postMessage('lock'));
  await expect(page.getByText(/with 1 patient/)).toHaveCount(0);
  await expect(page.getByText('Saved patients are locked')).toBeVisible();
});

test('what another tab changes at the last moment is not written over', async ({ page }) => {
  await save(page, 'Ben Ong', 'Zinc oxide', true);
  await toSaved(page);
  await fromMenu(page, 'Backup and restore');
  const file = await backUp(page);
  // The prescription is deleted, so the backup has something to add.
  await page.evaluate(() => {
    const request = indexedDB.open('rx-patients', 1);
    return new Promise<void>((resolve) => {
      request.onsuccess = () => {
        const change = request.result.transaction(['prescriptions'], 'readwrite');
        change.objectStore('prescriptions').clear();
        change.oncomplete = () => (request.result.close(), resolve());
      };
    });
  });
  await fromMenu(page, 'Backup and restore');
  await dialog(page, 'Backup').getByRole('radio', { name: 'Restore' }).click();
  await choose(page, file);
  await openIt(page);
  await expect(page.getByText(/^Adds 1 prescription or lab request\./)).toBeVisible();
  // After the last look, while what will be written is being encrypted, another tab deletes the patients.
  await page.evaluate(() => {
    const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
    let once = false;
    crypto.subtle.encrypt = async (...all) => {
      if (!once) {
        once = true;
        await new Promise<void>((resolve) => {
          const request = indexedDB.open('rx-patients', 1);
          request.onsuccess = () => {
            const change = request.result.transaction(['patients'], 'readwrite');
            change.objectStore('patients').clear();
            change.oncomplete = () => (request.result.close(), resolve());
          };
        });
      }
      return encrypt(...all);
    };
  });
  await button(page, 'Restore').click();
  await expect(page.getByText('Something was saved here meanwhile. Look at this again before restoring.')).toBeVisible();
  await expect(page.getByText(/^Adds 1 patient and 1 prescription or lab request\./)).toBeVisible();
  await button(page, 'Restore').click();
  await expect(page.getByText(/^Restored\./)).toBeVisible();
  await expect(page.getByText('Ben Ong').first()).toBeVisible();
});
