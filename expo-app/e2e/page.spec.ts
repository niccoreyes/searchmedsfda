/** The prescription page, its exports and the signature. */
import { expect, test as base, type Download, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const test = base.extend<{ watched: void }>({
  watched: [
    async ({ page, context }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => !/ResizeObserver loop/.test(String(error)) && problems.push(String(error)));
      page.on('console', (message) => {
        if (message.type() === 'error' && !/ERR_|Failed to load resource|access.control|Load failed/i.test(message.text())) problems.push(message.text());
      });
      await context.route('https://tx.fhirlab.net/**', (route) => route.abort());
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const medicine = (fields: Record<string, string>, i = 0) => ({
  key: `m${i}`, reg: '', generic: '', brand: '', strength: '', form: '', quantity: '', sig: '', ...fields,
});
const PARACETAMOL = medicine({ generic: 'Paracetamol', strength: '500 mg', form: 'tab', quantity: '10', sig: 'Take 1 tab' });

/** Opens the app on an unfinished prescription. With licence numbers the signature sits where `inspect` looks. */
async function open(page: Page, fields: object = {}, screen: 'rx' | 'page' = 'rx') {
  const rx = { id: 'a', patientId: 'b', patientName: 'Maria Santos', doctorName: 'Sample Doctor, MD', doctorLicence: '0000001', doctorPtr: '0000002', items: [PARACETAMOL], ...fields };
  await page.addInitScript((text) => {
    if (!localStorage.getItem('rx-expo-draft')) localStorage.setItem('rx-expo-draft', text);
  }, JSON.stringify({ rx, changed: Date.now() }));
  await page.goto(`/#${screen}`);
  if (screen === 'rx') await expect(page.getByRole('heading', { name: 'Signature' })).toBeVisible();
  else await expect(sheets(page).first()).toBeVisible();
}

const sheets = (page: Page) => page.getByRole('main').locator('svg.rx-page');
const panel = (page: Page) => page.getByRole('dialog', { name: 'Sign' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const signature = (page: Page) => page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('rx-expo-draft')!).rx.signature ?? null));
const picture = (page: Page) => page.getByRole('img', { name: 'Your signature' });

const SCRIBBLE = [[0.38, 0.95], [0.4, 0.05], [0.55, 0.2], [0.42, 0.5], [0.55, 0.85], [0.6, 0.45], [0.66, 0.65]] as const;

/** A made-up scribble drawn with the mouse in the open panel. */
async function scribble(page: Page) {
  const box = (await panel(page).getByRole('img', { name: /^Signature area/ }).boundingBox())!;
  const at = ([x, y]: readonly [number, number]) => [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...at(SCRIBBLE[0]));
  await page.mouse.down();
  for (const point of SCRIBBLE) await page.mouse.move(...at(point), { steps: 8 });
  await page.mouse.up();
}

async function sign(page: Page) {
  await page.getByRole('button', { name: /^Sign( again)?$/ }).click();
  await scribble(page);
  await button(page, 'Use signature').click();
  await expect(panel(page)).toBeHidden();
  await expect(picture(page)).toBeVisible();
}

/** A finger or stylus stroke, ended by `end`. */
async function touch(page: Page, points: number[][], end = 'pointerup') {
  await panel(page).getByRole('img', { name: /^Signature area/ }).evaluate((pad, [points, end]) => {
    const box = pad.getBoundingClientRect();
    const send = (type: string, [x, y]: number[], buttons: number) =>
      pad.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', buttons, clientX: box.left + box.width * x!, clientY: box.top + box.height * y!,
      }));
    send('pointerdown', points[0]!, 1);
    for (const point of points) send('pointermove', point, 1);
    send(end, points[points.length - 1]!, 0);
  }, [points, end] as const);
}

async function toPage(page: Page) {
  await button(page, 'View page').click();
  await expect(sheets(page).first()).toBeVisible();
}

async function savePictures(page: Page) {
  const downloads: Download[] = [];
  const collect = (download: Download) => downloads.push(download);
  page.on('download', collect);
  await button(page, 'Save picture').click();
  const message = page.getByRole('status').getByText(/pictures? saved in Downloads\.$/i);
  await expect(message).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => downloads.length).toBe(await sheets(page).count());
  page.off('download', collect);
  await page.getByRole('button', { name: 'Close message' }).click();
  return Promise.all(downloads.map(async (download) => ({ name: download.suggestedFilename(), data: readFileSync(await download.path()) })));
}

/** Size of the picture, and how many dark dots there are where the signature goes, above the printed name. */
const inspect = (page: Page, data: Buffer) =>
  page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 1545;
    canvas.height = 1999;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0, 1545, 1999);
    const pixels = context.getImageData(930, 1640, 430, 110).data;
    let dark = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i]! < 100) dark++;
    return { width: image.width, height: image.height, dark };
  }, data.toString('base64'));

/** Every text on the page with its place in page pixels. */
const texts = (page: Page, part?: string) =>
  sheets(page).locator(part ? `text[data-part="${part}"]` : 'text').evaluateAll((all) =>
    all.map((node) => {
      const box = (node as SVGTextElement).getBBox();
      const number = (name: string) => Number(node.getAttribute(name));
      return { text: node.textContent!, left: box.x, right: box.x + box.width, bottom: box.y + box.height, baseline: number('y'), size: number('font-size') };
    }),
  );

test('long medicine values wrap without touching the quantity', async ({ page }) => {
  await open(page, {
    items: [medicine({
      generic: 'Acetaminophen Extended Release Maximum Strength', brand: 'Extra Long Brand Name Example', strength: '650 mg extended release',
      form: 'film-coated tablet', quantity: '999', sig: 'Take one tablet by mouth every six hours as needed for pain',
    })],
  }, 'page');
  const lines = await texts(page, 'line');
  const [quantity] = await texts(page, 'quantity');
  expect(lines[0]!.right).toBeLessThanOrEqual(quantity!.left);
  for (const line of lines) expect(line.right).toBeLessThanOrEqual(1383);
  expect(lines[1]!.baseline - lines[0]!.baseline).toBeCloseTo(62.4);
  expect(lines.map((line) => line.text).join(' ')).toBe(
    'Acetaminophen Extended Release Maximum Strength (Extra Long Brand Name Example) 650 mg extended release film-coated tablet ' +
      'Sig. Take one tablet by mouth every six hours as needed for pain',
  );
});

test('every picture is a Letter-shaped page with the signature', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await sign(page);
  await toPage(page);
  for (let run = 1; run <= 10; run++) {
    const [file] = await savePictures(page);
    const info = await inspect(page, file!.data);
    expect([info.width, info.height]).toEqual([3090, 3998]);
    expect(info.dark, `signature in picture ${run}`).toBeGreaterThan(300);
  }
});

test('an unsigned prescription only leaves the app on purpose', async ({ page }) => {
  await open(page, {}, 'page');
  let downloads = 0;
  page.on('download', () => downloads++);
  const question = page.getByRole('dialog', { name: 'Before you save' });

  await button(page, 'Save picture').click();
  await expect(question).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await button(page, 'Print').click();
  await page.getByRole('dialog', { name: 'Before you print' }).getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(panel(page)).toBeVisible();
  expect(downloads).toBe(0);
  await button(page, 'Cancel').click();

  await button(page, 'Save picture').click();
  const download = page.waitForEvent('download');
  await button(page, 'Save picture anyway').click();
  expect((await inspect(page, readFileSync(await (await download).path()))).dark).toBe(0);

  // After signing, what was asked for is one press away.
  await button(page, 'Save picture').click();
  await button(page, 'Signature').click();
  await scribble(page);
  await button(page, 'Use signature').click();
  await expect(sheets(page).getByRole('img', { name: 'Signature' })).toBeVisible();
  const signed = page.waitForEvent('download');
  await page.getByRole('status').filter({ hasText: 'Signed.' }).getByRole('button', { name: 'Save picture' }).click();
  expect((await inspect(page, readFileSync(await (await signed).path()))).dark).toBeGreaterThan(300);
});

/** Counts prints, and stands in for the phone's share sheet. */
async function watchExits(page: Page, shares = true) {
  await page.addInitScript((shares) => {
    const out = { prints: 0, sent: [] as File[][], closed: false };
    Object.assign(window, { out, print: () => void out.prints++ });
    Object.defineProperty(navigator, 'canShare', { value: shares ? () => true : undefined, configurable: true });
    Object.defineProperty(navigator, 'share', {
      value: async ({ files }: { files: File[] }) => {
        if (!navigator.userActivation?.isActive) throw new DOMException('', 'NotAllowedError');
        out.sent.push(files);
        if (out.closed) throw new DOMException('', 'AbortError');
      },
      configurable: true,
    });
  }, shares);
}
type Out = { out: { prints: number; sent: File[][]; closed: boolean } };
const prints = (page: Page) => page.evaluate(() => (window as unknown as Out).out.prints);
const PICTURE = { kind: 'strokes', width: 300, height: 200, strokes: [[[20, 150, 0], [120, 20, 80], [280, 160, 200]]] };
const TWO = [medicine({ generic: 'Paracetamol', strength: '500 mg', sig: 'Take 1 tab' }), medicine({ brand: 'Samplemox', quantity: '21' }, 1)];

test('one sheet lists what is missing and leads to it', async ({ page }) => {
  await watchExits(page);
  await open(page, { patientName: '', doctorLicence: '', items: TWO, signature: PICTURE }, 'page');
  const before = page.getByRole('dialog', { name: 'Before you print' });
  const rows = before.getByRole('button', { name: /^(?!Close|Print anyway|Fill in)/ });
  await button(page, 'Print').click();
  await expect(rows).toHaveCount(4);
  expect(await rows.evaluateAll((all) => all.map((row) => row.getAttribute('aria-label')))).toEqual([
    'Patient name', 'Your PRC number', '1. Paracetamol 500 mg. No quantity', '2. Samplemox. No directions',
  ]);
  for (const box of await rows.evaluateAll((all) => all.map((row) => row.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(48);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-gaps.png` });
  expect(await prints(page)).toBe(0);

  await before.getByRole('button', { name: 'Fill in' }).click();
  await expect(page.getByLabel('Patient name')).toBeFocused();
  await expect(page.getByLabel('Patient name')).toBeInViewport({ ratio: 1 });
  await page.keyboard.type('Maria Santos');

  const lead = async (row: string, field: string) => {
    await toPage(page);
    await button(page, 'Print').click();
    await before.getByRole('button', { name: row }).click();
    const input = page.getByLabel(field, { exact: true });
    await expect(input).toBeFocused();
    await expect(input).toBeInViewport({ ratio: 0.99 });
    // The name of the medicine is in sight too.
    if (/\d$/.test(field)) await expect(page.getByRole('group', { name: `Medicine ${field.slice(-1)}` }).getByText(/Paracetamol|Samplemox/)).toBeInViewport({ ratio: 1 });
    await page.keyboard.type('1');
  };
  await lead('Your PRC number', 'PRC number');
  await lead('1. Paracetamol 500 mg. No quantity', 'Quantity 1');
  await lead('2. Samplemox. No directions', 'Sig 2');

  await toPage(page);
  await button(page, 'Print').click();
  await expect.poll(() => prints(page)).toBe(1);
  await expect(before).toHaveCount(0);
});

test('a page with gaps still prints when the doctor says so', async ({ page }) => {
  await watchExits(page);
  await open(page, { patientName: '', items: [], signature: PICTURE }, 'page');
  await button(page, 'Print').click();
  await expect(button(page, 'No medicines yet')).toBeVisible();
  await button(page, 'Print anyway').click();
  await expect.poll(() => prints(page)).toBe(1);
  await button(page, 'Print').click();
  await button(page, 'No medicines yet').click();
  await expect(page.getByLabel('Find by name')).toBeFocused();
});

test('Save goes to the field it cannot do without', async ({ page }) => {
  await open(page, { patientName: '', items: [medicine({ quantity: '1' })] });
  await button(page, 'Save').click();
  const name = page.getByLabel('Patient name');
  await expect(name).toBeFocused();
  await expect(page.getByRole('alert')).toHaveText('Fix: Needed to save');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-needed.png` });
  await page.keyboard.type('Maria');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await button(page, 'Save').click();
  await expect(page.getByLabel('Generic name 1')).toBeFocused();
  await page.keyboard.type('Paracetamol');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove medicine 1' }).click();
  await button(page, 'Save').click();
  await expect(page.getByLabel('Find by name')).toBeFocused();
  await expect(page.getByRole('alert')).toHaveText('Fix: Add a medicine or a lab test to save');
});

test('Send hands every page to the share sheet with one press', async ({ page }) => {
  await watchExits(page);
  const items = Array.from({ length: 10 }, (_, i) => medicine({ generic: `Medicine ${i}`, quantity: '1', sig: 'Take 1 tab' }, i));
  await open(page, { items, signature: PICTURE }, 'page');
  await expect(page.getByRole('main').getByRole('button', { name: /share/i })).toHaveCount(0);
  const bar = ['Save picture', 'Send', 'Print'].map((name) => button(page, name));
  const across = () => Promise.all(bar.map(async (one) => (await one.boundingBox())!.y));
  expect(new Set(await across()).size).toBe(1);

  await button(page, 'Send').click();
  const sent = () => page.evaluate(async () => Promise.all((window as unknown as Out).out.sent.map((files) => Promise.all(files.map(async (file) => {
    const { width, height } = await createImageBitmap(file);
    return { name: file.name, type: file.type, width, height };
  })))));
  await expect.poll(async () => (await sent()).length, { timeout: 30_000 }).toBe(1);
  const count = await sheets(page).count();
  const [files] = await sent();
  expect(files).toHaveLength(count);
  for (const file of files!) {
    expect(file).toMatchObject({ type: 'image/png', width: 3090, height: 3998 });
    expect(file.name).toMatch(/^rx-prescription-.*\.png$/);
    expect(file.name).not.toContain('Maria');
  }

  // Closing the share sheet says nothing.
  await page.evaluate(() => void ((window as unknown as Out).out.closed = true));
  await button(page, 'Send').click();
  // The pictures can be made anew, which takes as long as the first time.
  await expect.poll(async () => (await sent()).length, { timeout: 30_000 }).toBe(2);
  await expect(button(page, 'Send')).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText(/could not be sent|Press Send again/)).toHaveCount(0);

  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 700 });
    await expect.poll(async () => new Set(await across()).size, `one row at ${width}`).toBe(1);
  }
});

test('nothing made from a form that changed meanwhile leaves the app', async ({ page }) => {
  await watchExits(page);
  await page.addInitScript(() => {
    const toBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...given) {
      setTimeout(() => toBlob.apply(this, given), 1500);
    };
  });
  await open(page, { signature: PICTURE }, 'page');
  let downloads = 0;
  page.on('download', () => downloads++);
  for (const name of ['Send', 'Save picture']) {
    await button(page, name).click();
    await button(page, 'Back to the form').click();
    await page.getByLabel('Patient name').fill(`Pedro Reyes ${name}`);
    await expect(page.getByText('The page changed while it was being made. Please try again.')).toBeVisible();
    await page.getByRole('button', { name: 'Close message' }).click();
    await toPage(page);
  }
  expect(await page.evaluate(() => (window as unknown as Out).out.sent.length)).toBe(0);
  expect(downloads).toBe(0);
});

test('each paper of one patient is asked about and sent for itself', async ({ page }) => {
  await watchExits(page);
  await open(page, { signature: PICTURE, tests: [{ key: 't', name: '', preparation: '' }] }, 'page');
  const sent = () => page.evaluate(() => (window as unknown as Out).out.sent.map((files) => files[0]!.name.split('-')[0]));
  await button(page, 'Send').click();
  await expect.poll(sent, { timeout: 30_000 }).toEqual(['rx']);
  await page.getByRole('radio', { name: 'Lab request' }).click();
  await button(page, 'Send').click();
  const question = page.getByRole('dialog', { name: 'Before you send' });
  await expect(question.getByRole('button', { name: '1. Lab test. No name' })).toBeVisible();
  await question.getByRole('button', { name: 'Send anyway' }).click();
  await expect.poll(sent, { timeout: 30_000 }).toEqual(['rx', 'lab']);
});

test('without file sharing there is no Send', async ({ page }) => {
  await watchExits(page, false);
  await open(page, {}, 'page');
  await expect(button(page, 'Print')).toBeVisible();
  await expect(button(page, 'Send')).toHaveCount(0);
});

test('a signature that cannot be drawn stops the export', async ({ page }) => {
  await open(page, { signature: { kind: 'picture', png: 'data:image/png;base64,iVBORw0KGgo=' } });
  await button(page, 'View page').click();
  const message = 'Your saved signature could not be read. Please sign again.';
  await expect(page.getByRole('alert')).toContainText(message);
  let left = 0;
  page.on('download', () => left++);
  await page.evaluate(() => (window.print = () => { throw new Error('printed'); }));
  for (const name of ['Save picture', 'Print']) {
    await button(page, name).click();
    await expect(page.getByRole('status').getByText(message)).toBeVisible();
    await page.getByRole('button', { name: 'Close message' }).click();
  }
  expect(left).toBe(0);
});

test('dragging over the signature on the form never changes it', async ({ page }) => {
  await open(page);
  await sign(page);
  const before = await signature(page);
  await picture(page).scrollIntoViewIfNeeded();
  const box = (await picture(page).boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 20, box.y + box.height - 20, { steps: 10 });
  await page.mouse.up();
  await expect(panel(page)).toBeHidden();
  expect(await signature(page)).toBe(before);
});

test('cancelling or a stray dot keeps the old signature, undo removes one stroke', async ({ page }) => {
  await open(page);
  await sign(page);
  const before = await signature(page);

  await button(page, 'Sign again').click();
  await expect(button(page, 'Use signature')).toBeDisabled();
  await touch(page, [[0.5, 0.5]]);
  await button(page, 'Use signature').click();
  await expect(panel(page).getByRole('status')).toContainText('too small');
  await button(page, 'Undo last stroke').click();
  await expect(button(page, 'Use signature')).toBeDisabled();
  await touch(page, [[0.2, 0.2], [0.5, 0.8], [0.8, 0.2]]);
  await touch(page, [[0.2, 0.8], [0.8, 0.8]]);
  await button(page, 'Undo last stroke').click();
  await expect(button(page, 'Use signature')).toBeEnabled();
  await button(page, 'Clear').click();
  await expect(button(page, 'Use signature')).toBeDisabled();
  await touch(page, [[0.2, 0.2], [0.5, 0.8], [0.8, 0.2]]);
  await button(page, 'Cancel').click();
  await expect(panel(page)).toBeHidden();
  expect(await signature(page)).toBe(before);
});

test('a touch taken away by the phone still counts, and a reload keeps the signature', async ({ page }) => {
  await open(page);
  await button(page, 'Sign').click();
  // Small on purpose: it must print as large and sharp as any other.
  await touch(page, [[0.4, 0.6], [0.43, 0.4], [0.46, 0.6], [0.5, 0.42], [0.55, 0.55]], 'pointercancel');
  await button(page, 'Use signature').click();
  await expect(picture(page)).toBeVisible();
  expect(await signature(page)).toContain('strokes');
  await page.reload();
  await toPage(page);
  const [file] = await savePictures(page);
  expect((await inspect(page, file!.data)).dark).toBeGreaterThan(300);
});

test('there is room to sign, also after turning the phone', async ({ page }) => {
  test.skip(page.viewportSize()!.width > 600, 'Phones only');
  await open(page);
  await button(page, 'Sign').click();
  const pad = panel(page).getByRole('img', { name: /^Signature area/ });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-sign-empty.png` });
  expect((await pad.boundingBox())!.height).toBeGreaterThan(500);
  await scribble(page);
  const shape = () => pad.locator('path').first().evaluate((path) => {
    const { width, height } = (path as SVGPathElement).getBBox();
    return width / height;
  });
  const before = await shape();
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-sign.png` });
  await page.setViewportSize({ width: 740, height: 360 });
  await expect.poll(async () => (await pad.boundingBox())!.height).toBeLessThan(300);
  await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-sign-turned.png` });
  expect((await pad.boundingBox())!.height).toBeGreaterThan(140);
  expect(await shape()).toBeCloseTo(before, 0);
  for (const name of ['Cancel', 'Undo last stroke', 'Clear', 'Use signature']) await expect(button(page, name)).toBeInViewport({ ratio: 1 });
});

test('a photo loses its paper and is cut to the ink, removing asks first', async ({ page }) => {
  await open(page);
  const photo = (inkWidth: number) => page.evaluate((inkWidth) => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 700;
    const context = canvas.getContext('2d')!;
    const paper = context.createLinearGradient(0, 0, 900, 700);
    paper.addColorStop(0, '#f6f4ef');
    paper.addColorStop(1, '#bdb9b0');
    context.fillStyle = paper;
    context.fillRect(0, 0, 900, 700);
    context.lineWidth = 14;
    context.strokeStyle = '#14141e';
    if (inkWidth) context.strokeRect(150, 250, inkWidth, 120);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]!;
  }, inkWidth);
  const upload = async (base64: string) => {
    const chooser = page.waitForEvent('filechooser');
    await button(page, 'Upload photo').click();
    await (await chooser).setFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') });
  };
  await upload(await photo(200));
  await expect(page.getByText('Signature uploaded.')).toBeVisible();
  const read = () => page.evaluate(async () => {
    const image = new Image();
    image.src = JSON.parse(localStorage.getItem('rx-expo-draft')!).rx.signature.png;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    return { width: image.width, height: image.height, middle: context.getImageData(image.width / 2, image.height / 2, 1, 1).data[3] };
  });
  const found = await read();
  // Cut to the 214 x 134 ink, then enlarged to fill its place on the page.
  expect(found.width / found.height).toBeCloseTo(214 / 134, 1);
  expect(found.height).toBeGreaterThan(340);
  expect(found.middle).toBe(0);
  // Ink that needs only a little enlarging loses its paper just as well.
  await upload(await photo(580));
  await expect.poll(async () => (await read()).width).toBe(680);
  expect((await read()).middle).toBe(0);

  const before = await signature(page);
  await upload(await photo(0));
  await expect(page.getByText(/No signature found/)).toBeVisible();
  expect(await signature(page)).toBe(before);

  const question = page.getByRole('alertdialog', { name: 'Remove your saved signature?' });
  await button(page, 'Remove signature').click();
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(picture(page)).toBeVisible();
  await button(page, 'Remove signature').click();
  await question.getByRole('button', { name: 'Remove signature' }).click();
  await expect(page.getByText('No signature yet')).toBeVisible();
  expect(await signature(page)).toBe('null');
});

test('a long prescription continues on more pages, clear of the signature', async ({ page }) => {
  test.setTimeout(90_000);
  const sigs = Array.from({ length: 12 }, (_, i) => `Take 1 tablet of medicine ${i + 1} two times a day after meals for seven days, then stop`);
  const items = sigs.map((sig, i) => medicine({ generic: `Sample Medicine ${i + 1}`, strength: '10 mg', form: 'tab', quantity: String(i + 1), sig }, i));
  // One entry longer than a whole page.
  items.push(medicine({ generic: 'Tapering Medicine', quantity: '1', sig: Array.from({ length: 220 }, (_, i) => `step${i}`).join(' ') }, 99));
  await open(page, { items, notes: 'Return after one week.' });
  await sign(page);
  await toPage(page);
  const files = await savePictures(page);
  expect(files.length).toBeGreaterThan(2);
  expect(files[0]!.name).toContain(`page-1-of-${files.length}`);
  for (const file of files) expect((await inspect(page, file.data)).dark).toBeGreaterThan(300);

  const pages = await sheets(page).evaluateAll((all) => all.map((sheet) => ({
    lines: Array.from(sheet.querySelectorAll<SVGTextElement>('[data-part=line]'), (line) => ({ text: line.textContent!, bottom: line.getBBox().y + line.getBBox().height })),
    signatureTop: Number(sheet.querySelector('[data-part=signature]')!.getAttribute('y')),
    number: sheet.querySelector('[data-part=number]')!.textContent,
    header: sheet.textContent!.includes('Name:') && sheet.textContent!.includes('Signature'),
  })));
  pages.forEach((sheet, i) => {
    expect(sheet.number).toBe(`Page ${i + 1} of ${files.length}`);
    expect(sheet.header).toBe(true);
    for (const line of sheet.lines) expect(line.bottom).toBeLessThanOrEqual(sheet.signatureTop);
  });
  const all = pages.flatMap((sheet) => sheet.lines.map((line) => line.text)).join(' ');
  for (const sig of sigs) expect(all).toContain(sig);
  expect(all).toContain('Notes: Return after one week.');
  expect(all.match(/step\d+/g)).toHaveLength(220);
  // A medicine that fits a page is never split.
  sigs.forEach((sig, i) => {
    const having = pages.filter((sheet) => sheet.lines.some((line) => line.text.startsWith(`Sample Medicine ${i + 1} `)));
    expect(having).toHaveLength(1);
    expect(having[0]!.lines.map((line) => line.text).join(' ')).toContain(sig);
  });
});

test('long header and patient values stay between the edges', async ({ page }) => {
  const long = 'Maximiliano Bartholomew Encarnacion-Villafuerte Santos Delos Reyes the Third, MD, FPCP, FPSEM';
  await open(page, Object.fromEntries(
    ['doctorName', 'doctorSpecialty', 'clinicName', 'clinicAddress', 'doctorEmail', 'patientName', 'patientAddress'].map((name) => [name, long]),
  ), 'page');
  for (const text of await texts(page)) {
    expect(text.left, text.text).toBeGreaterThanOrEqual(99);
    expect(text.right, text.text).toBeLessThanOrEqual(1420);
  }
});

test('a long patient address stays readable on two lines', async ({ page }) => {
  const patientAddress = 'Unit 1203 Sample Tower, 45 Halimbawa Street, Barangay Sampaguita, Quezon City, Metro Manila 1100';
  await open(page, { patientAddress }, 'page');
  const lines = (await texts(page, 'patient')).filter((line) => /Unit 1203|Metro Manila/.test(line.text));
  expect(lines.map((line) => line.text).join(' ')).toBe(patientAddress);
  expect(lines).toHaveLength(2);
  for (const line of lines) {
    expect(line.size).toBeGreaterThanOrEqual(24);
    expect(line.bottom).toBeLessThanOrEqual(495);
  }
});

test('the date, age and contacts are written as on paper', async ({ page }) => {
  await open(page, { patientAge: '34', patientSex: 'female', doctorEmail: 'sample@example.com' });
  await page.getByLabel('Date', { exact: true }).fill('2026-01-01');
  await toPage(page);
  const all = (await texts(page)).map((text) => text.text);
  expect(all).toEqual(expect.arrayContaining(['01/01/2026', '34 / F', 'sample@example.com', 'LIC NO:  0000001', 'PTR: 0000002']));
});

test('dropped font downloads are tried again', async ({ page }) => {
  // The offline worker would fetch the fonts itself, where a test cannot drop them.
  await page.addInitScript(() => (ServiceWorkerContainer.prototype.register = () => new Promise(() => {})));
  const failed = new Set<string>();
  await page.route('**/*.woff2', (route) => {
    const url = route.request().url();
    if (failed.has(url)) return route.continue();
    failed.add(url);
    return route.abort('connectionreset');
  });
  await open(page, {}, 'page');
  expect(failed.size).toBe(10);
  const families = await page.evaluate(() => Array.from(document.fonts, (font) => `${font.family.replaceAll('"', '')} ${font.status}`));
  expect(new Set(families)).toEqual(new Set(['RxHead loaded', 'RxSans loaded', 'RxBody loaded']));
});

test('phone and desktop widths lay the page out identically', async ({ page }) => {
  await open(page, {
    doctorName: 'Sample Doctor, MD',
    items: [medicine({ generic: 'Paracetamol', sig: 'Take one tablet by mouth every six hours as needed for pain or fever above 38C' })],
  }, 'page');
  // Only text places are compared: the browser reports box sizes rounded to the zoom of the page.
  const places = async () => (await texts(page)).map(({ text, baseline, size }) => ({ text, baseline, size }));
  await page.setViewportSize({ width: 1280, height: 900 });
  const desktop = await places();
  await page.setViewportSize({ width: 375, height: 667 });
  await page.reload();
  await expect(sheets(page).first()).toBeVisible();
  expect(await places()).toEqual(desktop);
});

test('prints one sheet per page, with the signature', async ({ page, browserName }) => {
  const items = Array.from({ length: 10 }, (_, i) => medicine({ generic: `Medicine ${i}`, quantity: '1', sig: 'Take 1 tab' }, i));
  await open(page, { items });
  await sign(page);
  await toPage(page);
  await page.evaluate(() => (window.print = () => void ((window as { printed?: number }).printed = 1)));
  await button(page, 'Print').click();
  await page.waitForFunction(() => (window as { printed?: number }).printed);
  const count = await sheets(page).count();
  expect(count).toBeGreaterThan(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#root')).toBeHidden();
  await expect(page.locator('#rx-print [data-part=signature]')).toHaveCount(count);
  if (browserName === 'chromium') {
    const pdf = await page.pdf({ path: `e2e/screenshots/${test.info().project.name}-two-pages.pdf`, preferCSSPageSize: true });
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(count);
  }
});

test('signing and exporting work offline after one visit', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Being offline with a service worker can only be tested in Chromium');
  await open(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await sign(page);
  await toPage(page);
  const [file] = await savePictures(page);
  expect((await inspect(page, file!.data)).dark).toBeGreaterThan(300);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`looks right, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await open(page, { doctorName: 'Juan Dela Cruz, MD', doctorSpecialty: 'General Medicine', clinicName: 'Example Clinic', patientName: 'Maria Santos', patientAge: '34' });
    const sizes = page.viewportSize()!.width < 600 ? [page.viewportSize()!] : [{ width: 768, height: 1024 }, { width: 1280, height: 850 }];
    for (const size of sizes) {
      await page.setViewportSize(size);
      const shot = async (name: string) => {
        await page.waitForTimeout(300);
        await page.screenshot({ path: `e2e/screenshots/${test.info().project.name}-${size.width}-${colorScheme}-${name}.png` });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name).toBe(true);
      };
      await page.getByRole('button', { name: /^Sign( again)?$/ }).click();
      await scribble(page);
      await shot('pad');
      await button(page, 'Use signature').click();
      await picture(page).scrollIntoViewIfNeeded();
      await shot('form');
      await toPage(page);
      await shot('page');
      await page.getByRole('button', { name: /Back/ }).first().click();
    }
  });
}
