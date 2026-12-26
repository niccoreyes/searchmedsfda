import { expect, test, type Page } from '@playwright/test';

import { setPassphrase, unlock } from './passphrase';

// In WebKit, requests from a page with an offline worker cannot be answered by the test.
test.use({ serviceWorkers: 'block' });

const cors = { 'Access-Control-Allow-Origin': '*' };
const sig = (page: Page) => page.getByLabel('Sig 1', { exact: true });
const suggestions = (page: Page) => page.getByRole('group', { name: 'Suggestions for sig 1' });

/** The terminology server answers nothing here. What is asked about words is counted. */
async function start(page: Page) {
  const asked: string[] = [];
  await page.context().route('https://tx.fhirlab.net/**', (route) => {
    if (route.request().url().includes('expand')) asked.push(route.request().url());
    return route.fulfill({ status: 503, headers: cors });
  });
  await page.goto('/#rx');
  await page.getByLabel('Patient name', { exact: true }).fill('Maria Santos');
  await page.getByRole('button', { name: 'Custom medicine, not in the list' }).click();
  await page.getByLabel('Generic name 1', { exact: true }).fill('Amlodipine');
  return asked;
}

test('shorthand gets a chip without any server, which fills the sig and can be undone', async ({ page }) => {
  const asked = await start(page);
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
  expect(asked).toEqual([]);
});

test('a shorthand that is asked about can stay as it was typed', async ({ page }) => {
  await start(page);
  await page.getByLabel('Generic name 1', { exact: true }).fill('Tobramycin');
  await page.getByLabel('Form 1', { exact: true }).fill('Ophthalmic Solution');
  await sig(page).fill('1 gtt OS QID x 1 wk, OD x 1 wk');
  await expect(suggestions(page).getByRole('button', { name: 'OD is once a day' })).toBeVisible();
  await expect(suggestions(page).getByRole('button', { name: 'OD is right eye' })).toBeVisible();
  await expect(suggestions(page).getByRole('button', { name: /^Use:/ })).toHaveCount(0);
  await suggestions(page).getByRole('button', { name: 'Keep OD as typed' }).click();
  await suggestions(page).getByRole('button', { name: 'Use: 1 drop in the left eye four times a day for 1 week, OD for 1 week' }).click();
  await expect(sig(page)).toHaveValue('1 drop in the left eye four times a day for 1 week, OD for 1 week');
});

test('an abbreviation after "for" is looked up, and only written when it is picked', async ({ page }) => {
  await start(page);
  await sig(page).fill('1 tab bid for RA');
  await expect(suggestions(page).getByRole('button', { name: 'Use: 1 tablet twice a day for RA' })).toBeVisible();
  await suggestions(page).getByRole('button', { name: 'RA is rheumatoid arthritis', exact: true }).click();
  await expect(sig(page)).toHaveValue('1 tab bid for RA');
  await suggestions(page).getByRole('button', { name: 'RA is rheumatoid arthritis. Change' }).click();
  await suggestions(page).getByRole('button', { name: 'More meanings of RA' }).click();
  await suggestions(page).getByRole('button', { name: 'RA is rheumatoid arthritis', exact: true }).click();
  await suggestions(page).getByRole('button', { name: 'Use: 1 tablet twice a day for rheumatoid arthritis' }).click();
  await expect(sig(page)).toHaveValue('1 tablet twice a day for rheumatoid arthritis');
  await suggestions(page).getByRole('button', { name: 'Back to “1 tab bid for RA”' }).click();
  await expect(sig(page)).toHaveValue('1 tab bid for RA');
});

const quantity = (page: Page) => page.getByLabel('Quantity 1', { exact: true });
const suggested = (page: Page) => page.getByRole('group', { name: 'Suggested quantity' });

test('a picked meaning never moves to another word when the dosage form changes', async ({ page }) => {
  await start(page);
  const form = page.getByLabel('Form 1', { exact: true });
  await form.fill('Ophthalmic Solution');
  await sig(page).fill('1 gtt od pc for RA now');
  await suggestions(page).getByRole('button', { name: 'RA is rheumatoid arthritis', exact: true }).click();
  await expect(suggestions(page).getByRole('button', { name: /RA/ }).first()).toBeVisible();
  await form.fill('Tablet');
  await sig(page).focus();
  // The words are now read in another way, so the doctor is asked again.
  await expect(suggestions(page).getByRole('button', { name: 'RA is rheumatoid arthritis', exact: true })).toBeVisible();
  await expect(suggestions(page).getByRole('button', { name: /RA rheumatoid/ })).toHaveCount(0);
  await expect(sig(page)).toHaveValue('1 gtt od pc for RA now');
});

test('a complete sig gets a quantity, which follows the sig and can be undone', async ({ page }) => {
  await start(page);
  await page.getByLabel('Form 1', { exact: true }).fill('Tablet');
  await sig(page).fill('1 tablet bid for 7 days');
  const chip = suggested(page).getByRole('button', { name: 'Quantity 14, 2 a day for 7 days' });
  await expect(chip).toBeVisible();
  await expect(quantity(page)).toHaveValue('');
  await chip.click();
  await expect(quantity(page)).toHaveValue('14');
  await expect(chip).toHaveCount(0);

  // Writing the same sig in full changes nothing.
  await suggestions(page).getByRole('button', { name: 'Use: 1 tablet twice a day for 7 days' }).click();
  await page.waitForTimeout(600);
  await expect(suggested(page)).not.toContainText('earlier sig');

  await sig(page).fill('1 tablet twice a day for 10 days');
  await suggested(page).getByRole('button', { name: 'Quantity 20, 2 a day for 10 days' }).click();
  await expect(quantity(page)).toHaveValue('20');
  await suggested(page).getByRole('button', { name: 'Back to quantity “14”' }).click();
  await expect(quantity(page)).toHaveValue('14');

  await sig(page).fill('1 tablet as directed');
  await expect(suggested(page)).toContainText('Quantity 14 was for the earlier sig.');
  await suggested(page).getByRole('button', { name: 'Clear quantity “14”' }).click();
  await expect(quantity(page)).toHaveValue('');
  await expect(suggested(page)).toHaveCount(0);
});

test('full words get a quantity without the server, and a typed quantity is left alone', async ({ page }) => {
  await start(page);
  await sig(page).fill('1 tablet once a day');
  for (const name of ['Quantity 7 tablets for 7 days, 1 a day', 'Quantity 14 tablets for 14 days, 1 a day']) await expect(suggested(page).getByRole('button', { name })).toBeVisible();
  await suggested(page).getByRole('button', { name: 'Quantity 30 tablets for 30 days, 1 a day' }).click();
  await expect(quantity(page)).toHaveValue('30 tablets');

  await quantity(page).fill('5');
  await sig(page).fill('1 tablet twice a day for 7 days');
  await page.waitForTimeout(1000);
  await expect(suggested(page)).toHaveCount(0);
  await expect(quantity(page)).toHaveValue('5');

  await quantity(page).fill('');
  await sig(page).fill('1 drop to both eyes four times a day for 7 days');
  await expect(suggested(page)).toContainText('56 drops needed, 8 a day for 7 days');
  await expect(suggested(page).getByRole('button')).toHaveCount(0);
});

test('shorthand that can mean two things gets no quantity until the doctor has said which', async ({ page }) => {
  await start(page);
  await page.getByLabel('Generic name 1', { exact: true }).fill('Tobramycin');
  await page.getByLabel('Form 1', { exact: true }).fill('Solution');
  await sig(page).fill('1 drop od for 7 days');
  await expect(suggestions(page).getByRole('button', { name: 'OD is right eye' })).toBeVisible();
  await suggestions(page).getByRole('button', { name: 'OD is once a day' }).click();
  await expect(suggestions(page).getByRole('button', { name: 'Use: 1 drop once a day for 7 days' })).toBeVisible();
  await sig(page).fill('1 drop od for 7 days ');
  await expect(suggested(page)).toHaveCount(0);
  await page.getByLabel('Form 1', { exact: true }).fill('Capsule');
  await sig(page).fill('1 capsule od for 7 days');
  await expect(suggested(page).getByRole('button', { name: 'Quantity 7, 1 a day for 7 days' })).toBeVisible();
});

test('a quantity from a chip is questioned when the strength changes, and a typed one never', async ({ page }) => {
  await start(page);
  await page.getByLabel('Strength 1', { exact: true }).fill('500 mg');
  await page.getByLabel('Form 1', { exact: true }).fill('Tablet');
  await sig(page).fill('500 mg twice a day for 7 days');
  await suggested(page).getByRole('button', { name: /^Quantity 14,/ }).click();
  await page.getByLabel('Strength 1', { exact: true }).fill('250 mg');
  await expect(suggested(page)).toContainText('Quantity 14 was for the medicine as it was.');
  await expect(quantity(page)).toHaveValue('14');
  await suggested(page).getByRole('button', { name: /^Quantity 28,/ }).click();
  await expect(quantity(page)).toHaveValue('28');

  await quantity(page).fill('');
  await quantity(page).pressSequentially('28');
  await sig(page).fill('500 mg once a day for 7 days');
  await page.waitForTimeout(1000);
  await expect(suggested(page)).toHaveCount(0);
  await expect(quantity(page)).toHaveValue('28');
});

test('what stands below the suggestions stays put while typing goes on', async ({ page }) => {
  await start(page);
  await page.getByLabel('Form 1', { exact: true }).fill('Tablet');
  await sig(page).fill('1 tablet once a day');
  await expect(suggested(page).getByRole('button').first()).toBeVisible();
  const below = page.getByRole('button', { name: 'Remove medicine 1' });
  // From the foot of the field, because the browser may scroll it into view, and a long sig takes another line.
  const gap = async () => below.evaluate((button, field) => button.getBoundingClientRect().y - field!.getBoundingClientRect().bottom, await sig(page).elementHandle());
  const before = await gap();
  await sig(page).press('End');
  for (const letter of ' after breakfast') {
    await page.keyboard.type(letter);
    await page.waitForTimeout(60);
    expect(Math.abs((await gap()) - before)).toBeLessThan(1);
  }
  await expect(suggested(page).getByRole('button').first()).toBeVisible();
});

test('a chosen quantity stays with its own medicine and patient', async ({ page }) => {
  await start(page);
  await page.getByLabel('Form 1', { exact: true }).fill('Tablet');
  await sig(page).fill('1 tablet twice a day for 7 days');
  await suggested(page).getByRole('button', { name: /^Quantity 14,/ }).click();
  await page.getByRole('button', { name: 'Duplicate medicine 1' }).click();
  const second = page.getByRole('group', { name: 'Medicine 2' });
  await expect(second.getByLabel('Quantity 2', { exact: true })).toHaveValue('14');
  await expect(second.getByRole('group', { name: 'Suggested quantity' })).toHaveCount(0);
  await second.getByLabel('Quantity 2', { exact: true }).fill('');
  await second.getByLabel('Sig 2', { exact: true }).fill('1 tablet once a day for 5 days');
  await second.getByRole('button', { name: /^Quantity 5,/ }).click();
  await expect(quantity(page)).toHaveValue('14');
  await page.getByRole('button', { name: 'Move medicine 2 up' }).click();
  await expect(quantity(page)).toHaveValue('5');
  await expect(page.getByRole('group', { name: 'Medicine 1' }).getByRole('button', { name: 'Clear quantity “5”' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Medicine 2' }).getByRole('button', { name: 'Clear quantity “14”' })).toBeVisible();
});

test('the reading, which comes a moment later, does not move a quantity chip', async ({ page }) => {
  await start(page);
  await page.getByLabel('Form 1', { exact: true }).fill('Tablet');
  await sig(page).fill('1 tab twice a day for 7 days');
  const chip = suggested(page).getByRole('button', { name: /^Quantity 14,/ });
  await expect(chip).toBeVisible();
  const place = async () => (await chip.boundingBox())!.y - (await sig(page).boundingBox())!.y;
  const before = await place();
  await expect(suggestions(page).getByRole('button', { name: 'Use: 1 tablet twice a day for 7 days' })).toBeVisible();
  expect(await place()).toBe(before);
});

test('the next patient starts without the earlier quantity', async ({ page }) => {
  await start(page);
  await page.getByLabel('Patient name', { exact: true }).fill('Maria Santos');
  await page.getByLabel('Form 1', { exact: true }).fill('Tablet');
  await sig(page).fill('1 tablet twice a day for 7 days');
  await suggested(page).getByRole('button', { name: /^Quantity 14,/ }).click();
  await page.getByRole('button', { name: 'New prescription' }).click();
  await page.getByRole('button', { name: 'Clear and start new' }).click();
  await expect(page.getByLabel('Patient name', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Custom medicine, not in the list' }).click();
  await page.getByLabel('Form 1', { exact: true }).fill('Tablet');
  await expect(quantity(page)).toHaveValue('');
  await expect(suggested(page)).toHaveCount(0);
  await sig(page).fill('1 tablet once a day for 3 days');
  await suggested(page).getByRole('button', { name: /^Quantity 3,/ }).click();
  await expect(suggested(page)).not.toContainText('14');
});

test('the keyboard reaches a chip, and large text keeps it on the page', async ({ page }) => {
  await start(page);
  await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  await page.getByLabel('Form 1', { exact: true }).fill('Tablet');
  await sig(page).fill('3 tablets once a day for 3 days, then 2 tablets once a day for 3 days, then 1 tablet once a day for 3 days');
  const chip = suggested(page).getByRole('button', { name: /^Quantity 18,/ });
  await expect(chip).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await chip.focus();
  await page.keyboard.press('Enter');
  await expect(quantity(page)).toHaveValue('18');
  await suggested(page).getByRole('button', { name: 'Clear quantity “18”' }).focus();
  await page.keyboard.press('Enter');
  await expect(quantity(page)).toHaveValue('');
});

const parts = (page: Page, number = 1) => page.getByRole('group', { name: `Build sig ${number}` });
const part = (page: Page, name: string, number = 1) => parts(page, number).getByRole('button', { name, exact: true });

/** The fields of a medicine typed by hand. */
async function describe(page: Page, form: string, strength: string, number = 1) {
  await page.getByLabel(`Strength ${number}`, { exact: true }).fill(strength);
  await page.getByLabel(`Form ${number}`, { exact: true }).fill(form);
}

test('four taps write a sig without the server, the quantity follows, and undo goes back part by part', async ({ page }) => {
  await start(page);
  await describe(page, 'Tablet', '5 mg');
  await expect(sig(page)).toHaveValue('');
  await expect(parts(page)).toContainText('Common wording');
  for (const [name, now] of [['1 tablet', '1 tablet'], ['twice a day', '1 tablet twice a day'], ['after meals', '1 tablet twice a day after meals'], ['for 7 days', '1 tablet twice a day after meals for 7 days']] as const) {
    await part(page, name).click();
    await expect(sig(page)).toHaveValue(now);
  }
  await expect(quantity(page)).toHaveValue('');
  await suggested(page).getByRole('button', { name: 'Quantity 14, 2 a day for 7 days' }).click();
  await expect(quantity(page)).toHaveValue('14');
  await part(page, 'Undo “for 7 days”').click();
  await expect(sig(page)).toHaveValue('1 tablet twice a day after meals');
  await part(page, 'for 5 days').click();
  await suggested(page).getByRole('button', { name: 'Quantity 10, 2 a day for 5 days' }).click();
  for (const name of ['Undo “for 5 days”', 'Undo “after meals”', 'Undo “twice a day”', 'Clear sig']) await part(page, name).click();
  await expect(sig(page)).toHaveValue('');
  await expect(part(page, '1 tablet')).toBeVisible();
});

test('typing narrows the chips, and a chip keeps every typed letter', async ({ page }) => {
  await start(page);
  await describe(page, 'Syrup', '250 mg/5 mL');
  await expect(parts(page)).toContainText('Type the amount in mL first.');
  await expect(parts(page).getByRole('button')).toHaveCount(0);
  await sig(page).pressSequentially('Give 5');
  await part(page, 'Give 5 mL').click();
  await expect(sig(page)).toHaveValue('Give 5 mL');
  await sig(page).press('End');
  await sig(page).pressSequentially(' THR');
  await part(page, 'three times a day').click();
  await expect(sig(page)).toHaveValue('Give 5 mL THRee times a day');
  await part(page, 'Back to “Give 5 mL THR”').click();
  await expect(sig(page)).toHaveValue('Give 5 mL THR');
  await sig(page).fill('as told');
  await expect(parts(page)).toHaveCount(0);
});

test('Enter never takes a part', async ({ page }) => {
  await start(page);
  await describe(page, 'Tablet', '5 mg');
  await sig(page).fill('1 tablet tw');
  await expect(part(page, 'twice a day')).toBeVisible();
  await sig(page).press('Enter');
  await expect(sig(page)).toHaveValue('1 tablet tw');
});

test('shorthand after a part is spelled out too', async ({ page }) => {
  await start(page);
  await describe(page, 'Tablet', '5 mg');
  await part(page, '1 tablet').click();
  await sig(page).press('End');
  await sig(page).pressSequentially(' bid');
  await expect(parts(page)).toHaveCount(0);
  await suggestions(page).getByRole('button', { name: 'Use: 1 tablet twice a day' }).click();
  await expect(sig(page)).toHaveValue('1 tablet twice a day');
  await expect(part(page, 'for 7 days')).toBeVisible();
});

test('with two medicines only the one being written shows what comes next', async ({ page }) => {
  await start(page);
  await describe(page, 'Tablet', '5 mg');
  await page.getByRole('button', { name: 'Custom medicine, not in the list' }).click();
  await page.getByLabel('Generic name 2', { exact: true }).fill('Tobramycin');
  await describe(page, 'Ophthalmic Solution', '0.3%', 2);
  await part(page, '1 tablet').click();
  await part(page, 'once a day').click();
  await part(page, '1 drop', 2).click();
  await expect(parts(page)).toHaveCount(0);
  await part(page, 'in both eyes', 2).click();
  await part(page, 'four times a day', 2).click();
  await expect(page.getByLabel('Sig 2', { exact: true })).toHaveValue('1 drop in both eyes four times a day');
  await expect(sig(page)).toHaveValue('1 tablet once a day');
});

test('the keyboard goes from part to part, on a narrow phone with large text in the dark', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await start(page);
  await describe(page, 'Tablet', '5 mg');
  await part(page, '1 tablet').focus();
  await page.keyboard.press('Enter');
  await expect(part(page, 'once a day')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(part(page, 'in the morning')).toBeFocused();
  await expect(sig(page)).toHaveValue('1 tablet once a day');
  const height = async () => (await parts(page).boundingBox())!.height;
  expect(await height()).toBeLessThan(130);
  await parts(page).evaluate((row) => row.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `e2e/screenshots/${info.project.name}-sig-320-dark.png` });
  await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await part(page, 'for 30 days').focus();
  await expect(part(page, 'for 30 days')).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(sig(page)).toHaveValue('1 tablet once a day for 30 days');
  await page.screenshot({ path: `e2e/screenshots/${info.project.name}-sig-320-large.png` });
});

test('own earlier sigs come first while unlocked, and nothing of them stays readable', async ({ page }, info) => {
  await start(page);
  await describe(page, 'Tablet', '5 mg');
  const mine = 'One tablet every morning, skip if dizzy';
  await sig(page).fill(mine);
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await setPassphrase(page);
  await expect(page.getByText('Saved on this device. Maria Santos, 1 medicine.')).toBeVisible();

  const next = async (strength: string) => {
    await page.getByRole('button', { name: 'New prescription' }).click();
    const clear = page.getByRole('button', { name: 'Clear and start new' });
    if (await clear.isVisible({ timeout: 1000 }).catch(() => false)) await clear.click();
    await page.getByRole('button', { name: 'Custom medicine, not in the list' }).click();
    await page.getByLabel('Generic name 1', { exact: true }).fill('amlodipine');
    await describe(page, 'Tablet', strength);
  };
  await next('5 mg');
  const own = parts(page).getByRole('group', { name: 'From your saved prescriptions' });
  await expect(own.getByRole('button')).toHaveText([mine]);
  await expect(sig(page)).toHaveValue('');
  await own.evaluate((row) => row.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `e2e/screenshots/${info.project.name}-sig-earlier.png` });
  // Another strength is another medicine here.
  await page.getByLabel('Strength 1', { exact: true }).fill('10 mg');
  await expect(own).toHaveCount(0);
  await expect(part(page, '1 tablet')).toBeVisible();
  await page.getByLabel('Strength 1', { exact: true }).fill('5 mg');
  await sig(page).fill('one t');
  await own.getByRole('button', { name: mine }).click();
  await expect(sig(page)).toHaveValue('one tablet every morning, skip if dizzy');
  await part(page, 'Back to “one t”').click();
  await sig(page).fill('');
  await expect(own.getByRole('button')).toHaveText([mine]);

  // Only the unfinished form is readable, and it does not hold them.
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('skip if dizzy');
  const again = async () => {
    await page.getByRole('button', { name: 'Custom medicine, not in the list' }).click();
    await page.getByLabel('Generic name 1', { exact: true }).fill('Amlodipine');
    await describe(page, 'Tablet', '5 mg');
    await expect(part(page, '1 tablet')).toBeVisible();
    await page.waitForTimeout(500);
  };
  await page.getByRole('button', { name: 'Lock saved patients' }).click();
  await expect(page.getByText('No medicines yet')).toBeVisible();
  await again();
  await expect(own).toHaveCount(0);
  await page.reload();
  await expect(part(page, '1 tablet')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(own).toHaveCount(0);
});

test('a sig deleted in another tab is not offered here any more', async ({ page, context }) => {
  await start(page);
  await describe(page, 'Tablet', '5 mg');
  await sig(page).fill('1 tablet every morning');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await setPassphrase(page);
  await expect(page.getByText(/^Saved on this device/)).toBeVisible();
  await sig(page).fill('');
  const own = parts(page).getByRole('group', { name: 'From your saved prescriptions' });
  await expect(own.getByRole('button')).toHaveText(['1 tablet every morning']);

  const other = await context.newPage();
  await other.goto('/#rx');
  await other.getByRole('button', { name: 'Saved patients' }).click();
  await unlock(other);
  await other.getByRole('button', { name: 'Delete all saved patients' }).click();
  await other.getByRole('alertdialog').getByRole('button', { name: 'Delete everything' }).click();
  await expect(own).toHaveCount(0);
});

test('methotrexate named only by its brand is offered once a week alone', async ({ page }) => {
  await start(page);
  await page.getByLabel('Generic name 1', { exact: true }).fill('');
  await page.getByLabel('Brand name 1', { exact: true }).fill('Methotrexate Example');
  await describe(page, 'Tablet', '2.5 mg');
  await part(page, '1 tablet').click();
  await expect(part(page, 'once a week')).toBeVisible();
  await expect(part(page, 'once a day')).toHaveCount(0);
});
