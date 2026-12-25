import { readFile } from 'node:fs/promises';
import { test, expect } from 'playwright/test';
import type { Download, Page } from 'playwright';

const TEST_CSV = [
  'Updated as of Playwright fixture',
  'Registration Number,Generic Name,Brand Name,Dosage Form,Dosage Strength,Classification,Pharmacologic Category,Manufacturer',
  'TEST-1,Paracetamol,Test Brand,Tablet,500 mg,Prescription Drug (Rx),Analgesic,Test Manufacturer',
].join('\n');

async function openPrescription(page: Page, savedDraft?: object) {
  await page.route('https://tx.fhirlab.net/**', (route) => route.abort());
  await page.route('https://api.github.com/**', (route) => route.abort());
  await page.route('**/Combined_All_CPR.csv', (route) => route.fulfill({
    status: 200,
    contentType: 'text/csv',
    body: TEST_CSV,
  }));

  if (savedDraft) {
    await page.addInitScript((draft) => {
      localStorage.setItem('rxBuilderSave_v2', JSON.stringify(draft));
    }, savedDraft);
  }

  await page.goto('/');
  await page.locator('[data-tab="rx"]').click();
  // With licence numbers the signature sits where inspectPng() looks for it.
  await page.locator('#prc').fill('0000001');
  await page.locator('#ptr').fill('0000002');
}


type Medicine = Partial<Record<'generic' | 'brand' | 'strength' | 'form' | 'qty' | 'sig', string>>;

async function addMedicine(page: Page, medicine: Medicine) {
  await page.locator('#addBlank').click();
  const item = page.locator('#rxItems .rx-item').last();
  for (const [field, value] of Object.entries(medicine)) await item.locator(`.rx-${field}`).fill(value);
}

/** A made-up scribble drawn in the signing dialog with the mouse. */
async function drawSignature(page: Page) {
  await page.locator('#openSignature').click();
  const pad = page.locator('.signature-dialog canvas');
  const box = (await pad.boundingBox())!;
  const points = [[0.38, 0.95], [0.4, 0.05], [0.55, 0.2], [0.42, 0.5], [0.55, 0.85], [0.6, 0.45], [0.66, 0.65]];
  await page.mouse.move(box.x + box.width * points[0][0], box.y + box.height * points[0][1]);
  await page.mouse.down();
  for (const [x, y] of points) await page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 8 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Use signature' }).click();
  await expect(page.locator('#signaturePreview')).toBeVisible();
}

/** Click "Save as Image" and return every downloaded file. */
async function exportImages(page: Page) {
  const downloads: Download[] = [];
  const collect = (download: Download) => downloads.push(download);
  page.on('download', collect);
  await page.locator('#saveImageRx').click();
  await expect(page.locator('#toastContainer .toast').filter({ hasText: /saved!/ }).last()).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => downloads.length).toBe(await page.locator('#rxPrint .pg').count());
  page.off('download', collect);
  await page.locator('#toastContainer').evaluate((el: any) => el.replaceChildren());
  return Promise.all(downloads.map(async (download) => ({
    name: download.suggestedFilename(),
    data: await readFile((await download.path())!),
  })));
}

/** Image size and the number of dark pixels where the signature goes, above the printed name. */
async function inspectPng(page: Page, data: Buffer) {
  return page.evaluate(async (base64) => {
    const w = globalThis as any;
    const img = new w.Image();
    img.src = `data:image/png;base64,${base64}`;
    await img.decode();
    const canvas = w.document.createElement('canvas');
    canvas.width = 1545;
    canvas.height = 1999;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, 1545, 1999);
    const pixels = ctx.getImageData(930, 1640, 430, 110).data;
    let dark = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] < 100) dark += 1;
    return { width: img.width, height: img.height, dark };
  }, data.toString('base64'));
}

/** Boxes of the exported text, in page pixels (measured on the text itself). */
async function textBoxes(page: Page, selector: string) {
  return page.locator(`#rxPrint ${selector}`).evaluateAll((elements: any[]) => elements.map((el) => {
    const pageRect = el.closest('.pg').getBoundingClientRect();
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(el);
    const rect = range.getBoundingClientRect();
    return {
      text: el.textContent as string,
      left: rect.left - pageRect.left,
      right: rect.right - pageRect.left,
      top: rect.top - pageRect.top,
    };
  }));
}

test('loading a patient preserves medications already selected', async ({ page }) => {
  await openPrescription(page, {
    meta: { ptName: 'Loaded Patient' },
    items: [{ genericName: 'Saved Medication', qty: '30' }],
    signature: '',
  });

  await page.locator('#addBlank').click();
  await page.locator('#rxItems .rx-item').first().locator('.rx-generic').fill('Selected Medication');
  await page.locator('#rxItems .rx-item').first().locator('.rx-qty').fill('10');

  await page.locator('#loadLocal').click();

  await expect(page.locator('#ptName')).toHaveValue('Loaded Patient');
  await expect(page.locator('#rxItems .rx-item')).toHaveCount(1);
  await expect(page.locator('#rxItems .rx-item').first().locator('.rx-generic')).toHaveValue('Selected Medication');
  await expect(page.locator('#rxItems .rx-item').first().locator('.rx-qty')).toHaveValue('10');
});

test('loading a patient restores saved medications when the active prescription is empty', async ({ page }) => {
  await openPrescription(page, {
    meta: { ptName: 'Empty Prescription Patient' },
    items: [{ genericName: 'Saved Medication', qty: '30' }],
    signature: '',
  });

  await page.locator('#loadLocal').click();

  await expect(page.locator('#ptName')).toHaveValue('Empty Prescription Patient');
  await expect(page.locator('#rxItems .rx-item')).toHaveCount(1);
  await expect(page.locator('#rxItems .rx-item').first().locator('.rx-generic')).toHaveValue('Saved Medication');
  await expect(page.locator('#rxItems .rx-item').first().locator('.rx-qty')).toHaveValue('30');
});

test('image export preserves layout for long medication values', async ({ page }) => {
  await openPrescription(page);

  await addMedicine(page, {
    generic: 'Acetaminophen Extended Release Maximum Strength',
    brand: 'Extra Long Brand Name Example',
    strength: '650 mg extended release',
    form: 'film-coated tablet',
    qty: '999',
    sig: 'Take one tablet by mouth every six hours as needed for pain',
  });
  await drawSignature(page);
  await exportImages(page);

  const lines = await textBoxes(page, '.pg-line');
  const [qty] = await textBoxes(page, '.pg-qty');
  expect(lines[0].right).toBeLessThanOrEqual(qty.left);
  for (const line of lines) expect(line.right).toBeLessThanOrEqual(1383);
  expect(lines[1].top - lines[0].top).toBeGreaterThanOrEqual(43.8 * 1.4 - 1);
  expect(lines.map((line) => line.text).join(' ')).toBe(
    'Acetaminophen Extended Release Maximum Strength (Extra Long Brand Name Example) '
    + '650 mg extended release film-coated tablet '
    + 'Sig. Take one tablet by mouth every six hours as needed for pain',
  );
});

test('every export is a Letter-shaped page that contains the signature', async ({ page }) => {
  test.setTimeout(120_000);
  await openPrescription(page);
  await addMedicine(page, { generic: 'Paracetamol', strength: '500 mg', form: 'tab', qty: '10', sig: 'Take 1 tab' });
  await drawSignature(page);

  for (let run = 0; run < 10; run += 1) {
    const [file] = await exportImages(page);
    const info = await inspectPng(page, file.data);
    expect([info.width, info.height]).toEqual([3090, 3998]);
    expect(info.dark, `signature in export ${run + 1}`).toBeGreaterThan(300);
  }
});

test('an unsigned prescription is only exported on purpose', async ({ page }) => {
  await openPrescription(page);
  await addMedicine(page, { generic: 'Paracetamol' });
  let downloads = 0;
  page.on('download', () => { downloads += 1; });

  await page.locator('#saveImageRx').click();
  await expect(page.getByRole('alertdialog')).toContainText('no signature');
  await page.getByRole('button', { name: 'Add signature' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(downloads).toBe(0);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.locator('#saveImageRx').click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export unsigned' }).click();
  const info = await inspectPng(page, await readFile((await (await download).path())!));
  expect(info.dark).toBe(0);
});

/** Run a touch or pen stroke through the pad; ends with `end`. */
async function stroke(page: Page, points: number[][], end = 'pointerup') {
  await page.locator('.signature-dialog canvas').evaluate((pad: any, { points, end }) => {
    const w = pad.ownerDocument.defaultView;
    const box = pad.getBoundingClientRect();
    const send = (type: string, [x, y]: number[], buttons: number) => pad.dispatchEvent(new w.PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', buttons, clientX: box.left + box.width * x, clientY: box.top + box.height * y,
    }));
    send('pointerdown', points[0], 1);
    for (const point of points) send('pointermove', point, 1);
    send(end, points[points.length - 1], 0);
  }, { points, end });
}

const storedSignature = (page: Page) => page.evaluate(() => (globalThis as any).localStorage.getItem('rxSignatureData'));

test('touching the signature on the page never changes it', async ({ page }) => {
  await openPrescription(page);
  await drawSignature(page);
  const before = await storedSignature(page);
  const card = page.locator('.signature-card');
  await card.scrollIntoViewIfNeeded();
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 20, box.y + box.height - 20, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await storedSignature(page)).toBe(before);
});

test('cancelling or a stray dot keeps the old signature; undo removes one stroke', async ({ page }) => {
  await openPrescription(page);
  await drawSignature(page);
  const before = await storedSignature(page);

  await page.locator('#openSignature').click();
  await expect(page.getByRole('button', { name: 'Use signature' })).toBeDisabled();
  await stroke(page, [[0.5, 0.5]]);
  await page.getByRole('button', { name: 'Use signature' }).click();
  await expect(page.getByRole('dialog')).toContainText('too small');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Use signature' })).toBeDisabled();
  await stroke(page, [[0.2, 0.2], [0.5, 0.8], [0.8, 0.2]]);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await storedSignature(page)).toBe(before);
});

test('a small signature is stored at print resolution', async ({ page }) => {
  await openPrescription(page);
  await page.locator('#openSignature').click();
  await stroke(page, [[0.4, 0.6], [0.43, 0.4], [0.46, 0.6], [0.5, 0.42], [0.55, 0.55]]);
  await page.getByRole('button', { name: 'Use signature' }).click();
  await expect(page.locator('#signaturePreview')).toBeVisible();
  const size = await page.locator('#signaturePreview').evaluate((img: any) => Math.max(img.naturalWidth, img.naturalHeight));
  expect(size).toBeGreaterThan(1000);
});

test('a cancelled touch keeps the signature, and a reload keeps it too', async ({ page }) => {
  await openPrescription(page);
  await page.locator('#openSignature').click();
  await stroke(page, [[0.2, 0.8], [0.3, 0.3], [0.45, 0.2], [0.55, 0.6], [0.7, 0.7]], 'pointercancel');
  await page.getByRole('button', { name: 'Use signature' }).click();
  await expect.poll(() => storedSignature(page)).toContain('data:image/png');

  await page.reload();
  await page.locator('[data-tab="rx"]').click();
  await page.locator('#prc').fill('0000001');
  await page.locator('#ptr').fill('0000002');
  const [file] = await exportImages(page);
  expect((await inspectPng(page, file.data)).dark).toBeGreaterThan(300);
});

test('an uploaded photo is trimmed to its ink and loses its paper background', async ({ page }) => {
  await openPrescription(page);
  const photo = await page.evaluate(() => {
    const canvas = (globalThis as any).document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 700;
    const ctx = canvas.getContext('2d');
    const paper = ctx.createLinearGradient(0, 0, 900, 700);
    paper.addColorStop(0, '#f6f4ef');
    paper.addColorStop(1, '#bdb9b0');
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, 900, 700);
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#14141e';
    ctx.strokeRect(300, 250, 200, 120);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
  });
  await page.locator('#signatureFileInput').setInputFiles({ name: 'sig.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo, 'base64') });
  await expect(page.locator('#toastContainer')).toContainText('Signature uploaded');

  const result = await page.evaluate(async () => {
    const w = globalThis as any;
    const img = new w.Image();
    img.src = w.localStorage.getItem('rxSignatureData');
    await img.decode();
    const canvas = w.document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return { width: img.width, height: img.height, centreAlpha: ctx.getImageData(img.width / 2, img.height / 2, 1, 1).data[3] };
  });
  // Trimmed to the 214 x 134 ink, then enlarged to fill its place on the page.
  expect(result.width / result.height).toBeCloseTo(214 / 134, 1);
  expect(result.height).toBeGreaterThan(340);
  expect(result.centreAlpha).toBe(0);
});

test('long prescriptions continue on further pages without touching the signature', async ({ page }) => {
  test.setTimeout(90_000);
  await openPrescription(page);
  await drawSignature(page); // before the "Added" pop-ups stack up over the pad
  const sigs: string[] = [];
  for (let i = 1; i <= 12; i += 1) {
    sigs.push(`Take 1 tablet of medicine ${i} two times a day after meals for seven days, then stop`);
    await addMedicine(page, { generic: `Sample Medicine ${i}`, strength: '10 mg', form: 'tab', qty: String(i), sig: sigs[i - 1] });
  }
  // One entry longer than a whole page.
  const long = Array.from({ length: 220 }, (_, i) => `step${i}`).join(' ');
  await addMedicine(page, { generic: 'Tapering Medicine', qty: '1', sig: long });
  await page.locator('#rxNotes').fill('Return after one week.');
  const files = await exportImages(page);

  expect(files.length).toBeGreaterThan(2);
  expect(files[0].name).toContain(`page-1-of-${files.length}`);
  for (const file of files) expect((await inspectPng(page, file.data)).dark).toBeGreaterThan(300);

  const pages = await page.locator('#rxPrint .pg').evaluateAll((elements: any[]) => elements.map((el) => ({
    lines: Array.from(el.querySelectorAll('.pg-line')).map((line: any) => ({ text: line.textContent, bottom: line.offsetTop + line.offsetHeight })),
    signatureTop: el.querySelector('.pg-signature').offsetTop,
    number: el.querySelector('.pg-number').textContent,
    header: el.textContent.includes('Name:') && el.textContent.includes('Signature'),
  })));
  pages.forEach((entry, index) => {
    expect(entry.number).toBe(`Page ${index + 1} of ${files.length}`);
    expect(entry.header).toBe(true);
    for (const line of entry.lines) expect(line.bottom).toBeLessThanOrEqual(entry.signatureTop);
  });
  const all = pages.flatMap((entry) => entry.lines.map((line) => line.text)).join(' ');
  for (const sig of sigs) expect(all).toContain(sig);
  expect(all).toContain('Notes: Return after one week.');
  expect(all.match(/step\d+/g)).toHaveLength(220);
  // A medicine that fits a page is never split across two.
  for (let i = 1; i <= 12; i += 1) {
    const withName = pages.filter((entry) => entry.lines.some((line) => line.text.startsWith(`Sample Medicine ${i} `)));
    expect(withName).toHaveLength(1);
    expect(withName[0].lines.map((line) => line.text).join(' ')).toContain(sigs[i - 1]);
  }
});

test('long header and patient values shrink onto one line', async ({ page }) => {
  await openPrescription(page);
  const long = 'Maximiliano Bartholomew Encarnacion-Villafuerte Santos Delos Reyes the Third, MD, FPCP, FPSEM';
  for (const id of ['docName', 'docSpecialty', 'clinic', 'clinicAddr', 'docEmail', 'ptName', 'ptAddr']) await page.locator(`#${id}`).fill(long);
  await addMedicine(page, { generic: 'Paracetamol' });
  await drawSignature(page);
  await exportImages(page);

  const boxes = await textBoxes(page, '.pg-text');
  for (const box of boxes) {
    expect(box.left, box.text).toBeGreaterThanOrEqual(99);
    expect(box.right, box.text).toBeLessThanOrEqual(1420);
  }
});

test('a long patient address stays readable on two lines', async ({ page }) => {
  await openPrescription(page);
  const address = 'Unit 1203 Sample Tower, 45 Halimbawa Street, Barangay Sampaguita, Quezon City, Metro Manila 1100';
  await page.locator('#ptAddr').fill(address);
  await addMedicine(page, { generic: 'Paracetamol' });
  await drawSignature(page);
  await exportImages(page);
  const lines = await page.locator('#rxPrint .pg-text').evaluateAll((els: any[]) => els
    .map((el) => ({ text: el.textContent, size: parseFloat(el.style.fontSize), bottom: el.offsetTop + el.offsetHeight }))
    .filter((line) => /Unit 1203|Metro Manila/.test(line.text)));
  expect(lines.map((line) => line.text).join(' ')).toBe(address);
  expect(lines).toHaveLength(2);
  for (const line of lines) {
    expect(line.size).toBeGreaterThanOrEqual(24);
    expect(line.bottom).toBeLessThanOrEqual(495);
  }
});

test('dropped font downloads are retried', async ({ page }) => {
  const failed = new Set<string>();
  await page.route('**/fonts/*.woff2', (route) => {
    const url = route.request().url();
    if (failed.has(url)) return route.continue();
    failed.add(url);
    return route.abort('connectionreset');
  });
  await openPrescription(page);
  await addMedicine(page, { generic: 'Paracetamol' });
  await drawSignature(page);
  const [image] = await exportImages(page);
  expect(failed.size).toBeGreaterThan(5);
  expect((await inspectPng(page, image.data)).dark).toBeGreaterThan(300);
});

test('new prescriber fields are saved in drafts, old drafts still load, dates do not shift', async ({ page }) => {
  await openPrescription(page, {
    meta: { ptName: 'Old Draft', rxDate: '2026-01-01', ptSex: 'Female', ptAge: '34', docName: 'Sample Doctor' },
    items: [],
    signature: '',
  });
  await page.locator('#loadLocal').click();
  await page.locator('#rxDate').fill('2026-01-01');
  await addMedicine(page, { generic: 'Paracetamol' });
  await drawSignature(page);
  await exportImages(page);
  const text = (await textBoxes(page, '.pg-text')).map((box) => box.text);
  expect(text).toContain('01/01/2026');
  expect(text).toContain('34 / F');
  expect(text).not.toContain(' | ');

  await page.locator('#docSpecialty').fill('Family Medicine');
  await page.locator('#docEmail').fill('sample@example.com');
  await page.locator('#docPhone').fill('09000000000');
  await page.locator('#saveLocal').click();
  await page.locator('#docSpecialty').fill('');
  await page.locator('#docEmail').fill('');
  await page.locator('#docPhone').fill('');
  await page.locator('#loadLocal').click();
  await expect(page.locator('#docSpecialty')).toHaveValue('Family Medicine');
  await expect(page.locator('#docEmail')).toHaveValue('sample@example.com');
  await expect(page.locator('#docPhone')).toHaveValue('09000000000');
});

test('phone and desktop widths lay the page out identically', async ({ page }) => {
  await openPrescription(page);
  await page.locator('#docName').fill('Sample Doctor, MD');
  await addMedicine(page, { generic: 'Paracetamol', sig: 'Take one tablet by mouth every six hours as needed for pain or fever above 38C' });
  await drawSignature(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await exportImages(page);
  const desktop = await textBoxes(page, '.pg-text');
  await page.setViewportSize({ width: 375, height: 667 });
  await exportImages(page);
  expect(await textBoxes(page, '.pg-text')).toEqual(desktop);
});

test('print produces one PDF page per prescription page', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'PDF output is only available in Chromium');
  await openPrescription(page);
  await page.evaluate(() => {
    const w = globalThis as any;
    w.__printed = 0;
    w.print = () => { w.__printed += 1; };
  });
  await addMedicine(page, { generic: 'Paracetamol', sig: 'Take 1 tab' });
  await drawSignature(page);

  const pdfPages = async () => (await page.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type\s*\/Page\b/g)!.length;
  await page.locator('#printRx').click();
  await expect.poll(() => page.evaluate(() => (globalThis as any).__printed)).toBe(1);
  expect(await pdfPages()).toBe(1);

  for (let i = 0; i < 9; i += 1) await addMedicine(page, { generic: `Medicine ${i}`, sig: 'Take 1 tab' });
  await page.locator('#printRx').click();
  await expect.poll(() => page.evaluate(() => (globalThis as any).__printed)).toBe(2);
  const sheets = await page.locator('#rxPrint .pg').count();
  expect(sheets).toBeGreaterThan(1);
  expect(await pdfPages()).toBe(sheets);
});

test('export still works offline after one visit', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Offline service worker emulation is only reliable in Chromium');
  await page.goto('/');
  await page.evaluate(async () => { await (globalThis as any).navigator.serviceWorker.ready; });
  await context.setOffline(true);
  await page.reload();
  await page.locator('[data-tab="rx"]').click();
  await page.locator('#prc').fill('0000001');
  await page.locator('#ptr').fill('0000002');
  await addMedicine(page, { generic: 'Paracetamol' });
  await drawSignature(page);
  const [file] = await exportImages(page);
  expect((await inspectPng(page, file.data)).dark).toBeGreaterThan(300);
});

test.describe('prescription date', () => {
  test.use({ timezoneId: 'Asia/Manila' });

  test('uses the local date, before 8 AM in Manila', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-24T22:30:00Z') }); // 6:30 AM on Dec 25
    await openPrescription(page);
    await expect(page.locator('#rxDate')).toHaveValue('2026-12-25');
  });

  test('loading a draft uses the present date', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-25T02:00:00Z') });
    await openPrescription(page, {
      meta: { ptName: 'Loaded Patient', rxDate: '2026-10-30' },
      items: [],
      signature: '',
    });
    await page.locator('#loadLocal').click();
    await expect(page.locator('#ptName')).toHaveValue('Loaded Patient');
    await expect(page.locator('#rxDate')).toHaveValue('2026-12-25');
  });

  test('resuming on a later day updates the date unless the user chose one', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-25T02:00:00Z') });
    await openPrescription(page);
    const resume = () => page.evaluate(() => {
      const doc = (globalThis as any).document;
      doc.dispatchEvent(new Event('visibilitychange'));
    });

    await page.clock.setSystemTime(new Date('2026-12-26T02:00:00Z'));
    await resume();
    await expect(page.locator('#rxDate')).toHaveValue('2026-12-26');

    await page.locator('#rxDate').fill('2026-12-20');
    await page.clock.setSystemTime(new Date('2026-12-27T02:00:00Z'));
    await resume();
    await expect(page.locator('#rxDate')).toHaveValue('2026-12-20');
  });
});

test.describe('drug list', () => {
  // The service worker would answer with the real list.
  test.use({ serviceWorkers: 'block' });

  test('search and quick add leave out expired and animal products', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-25T10:00:00+08:00'));
    await page.route('https://tx.fhirlab.net/**', (route) => route.abort());
    await page.route('https://api.github.com/**', (route) => route.abort());
    await page.route('**/Combined_All_CPR.csv', (route) => route.fulfill({
      status: 200,
      contentType: 'text/csv',
      body: [
        'Registration Number,Generic Name,Brand Name,Dosage Form,Dosage Strength,Classification,Pharmacologic Category,Manufacturer,Expiry Date',
        'DR-1,Sampledrug,Current,Tablet,1 mg,Prescription Drug (RX),,Test,02 October 2028',
        'DR-2,Sampledrug,Lapsed,Tablet,1 mg,Prescription Drug (RX),,Test,24 December 2026',
        'DR-3,Sampledrug,Lasttoday,Tablet,1 mg,Prescription Drug (RX),,Test,25 December 2026',
        'DR-4,Sampledrug,Levetra,Tablet,1 mg,Prescription Drug (RX),,Test,',
        'VR-5,Sampledrug,Animalonly,Tablet,1 mg,Prescription Drug (RX),,Test,02 October 2028',
      ].join('\n'),
    }));
    await page.goto('/');
    await page.locator('#q').fill('sampledrug');
    const results = page.locator('.results-container');
    await expect(results.getByText('Current').first()).toBeVisible();
    for (const brand of ['Lasttoday', 'Levetra']) await expect(results.getByText(brand).first()).toBeVisible();
    for (const brand of ['Lapsed', 'Animalonly']) await expect(results.getByText(brand)).toHaveCount(0);
    await page.locator('#drugQuick').evaluate((el: any) => { el.value = 'sampledrug'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await expect(page.locator('#sideResults > *')).toHaveCount(3);
    await page.locator('#btnShowVet').evaluate((el: any) => el.click());
    await expect(results.getByText('Animalonly').first()).toBeVisible();
  });
});
