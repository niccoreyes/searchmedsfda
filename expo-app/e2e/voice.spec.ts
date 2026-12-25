import { expect, test, type Page } from '@playwright/test';

// In WebKit, requests from a page with an offline worker cannot be answered by the test.
test.use({ serviceWorkers: 'block' });

const cors = { 'Access-Control-Allow-Origin': '*' };
const KNOWN: Record<string, string[]> = {
  Amoxicillin: ['amoxicillin'], Metformin: ['metformin'], Losartan: ['losartan'], Hydralazine: ['hydralazine'], Hydroxyzine: ['hydroxyzine'], Acetaminophen: ['acetaminophen', 'paracetamol'],
};
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const heard = (page: Page) => page.getByRole('dialog', { name: 'Add by voice' }).getByRole('listitem');

/** A speech service that hears what the test says. */
async function start(page: Page, { server = true, speech = true } = {}) {
  const asked: string[] = [];
  await page.context().route('https://tx.fhirlab.net/**', (route) => {
    const url = decodeURIComponent(route.request().url().replaceAll('+', ' '));
    if (!url.includes('$expand')) return route.fulfill({ json: { resourceType: 'CodeSystem', version: '2026.12.10.0810', count: 65476 }, headers: cors });
    asked.push(url);
    if (!server) return route.fulfill({ status: 503, headers: cors });
    const contains = Object.entries(KNOWN).filter(([, names]) => names.some((name) => url.includes(`wild:"${name}"`))).map(([display, names]) => ({ display, designation: names.map((value) => ({ value })) }));
    return route.fulfill({ json: { resourceType: 'ValueSet', expansion: { contains } }, headers: cors });
  });
  await page.addInitScript((speech) => {
    const scope = window as unknown as Record<string, unknown>;
    let now: { onresult: (event: unknown) => void; onend: () => void } | undefined;
    let results: unknown[] = [];
    class Recognition {
      onresult = () => {};
      onend = () => {};
      onerror = () => {};
      start() {
        now = this;
        results = [];
        scope.listening = Number(scope.listening ?? 0) + 1;
      }
      stop() {
        now = undefined;
        this.onend();
      }
      abort() {
        now = undefined;
      }
    }
    scope.SpeechRecognition = scope.webkitSpeechRecognition = speech ? Recognition : undefined;
    scope.say = (transcript: string, isFinal = true) => {
      const result = Object.assign([{ transcript }], { isFinal });
      const all = [...results, result];
      if (isFinal) results = all;
      now!.onresult({ results: all });
    };
    // As browsers do after a pause.
    scope.pause = () => now!.onend();
    scope.fail = (error: string) => (now as unknown as { onerror: (event: unknown) => void }).onerror({ error });
  }, speech);
  await page.goto('/#rx');
  await button(page, 'Add medicines by voice').click();
  return asked;
}
const say = (page: Page, words: string, final = true) => page.evaluate(([words, final]) => (window as unknown as { say: (words: string, final: boolean) => void }).say(words as string, final as boolean), [words, final] as const);

test('medicines are said one after another, reviewed and added together', async ({ page }) => {
  const asked = await start(page);
  await expect(page.getByText(/sound goes to/)).toBeVisible();
  await button(page, 'Use the microphone').click();
  await say(page, 'amoksisilin 500 mg', false);
  await expect(page.getByText('amoksisilin 500 mg')).toBeVisible();
  await expect(heard(page)).toHaveCount(0);
  await say(page, 'amoksisilin 500 mg capsule one cap three times a day for seven days quantity 21');
  await expect(heard(page).first()).toContainText('Amoxicillin');
  await expect(heard(page).first()).toContainText('In SNOMED CT · heard “amoksisilin”');

  // The browser stops after a pause; listening goes on.
  await page.evaluate(() => (window as unknown as { pause: () => void }).pause());
  await expect.poll(() => page.evaluate(() => (window as unknown as { listening: number }).listening)).toBe(2);
  await say(page, 'losartan 50 mg tablet one tablet once a day');
  await expect(heard(page)).toHaveCount(2);
  // Nothing is on the prescription yet.
  await expect(page.getByRole('group', { name: 'Medicine 1', includeHidden: true })).toHaveCount(0);

  await expect(button(page, 'Add 2 medicines')).toBeInViewport();
  await button(page, 'Add 2 medicines').click();
  await expect(page.getByLabel('Quantity 1', { exact: true })).toHaveValue('21');
  await expect(page.getByLabel('Sig 1', { exact: true })).toHaveValue('1 cap 3 times a day for 7 days');
  await expect(page.getByLabel('Sig 2', { exact: true })).toHaveValue('1 tablet once a day');
  await button(page, 'Undo').click();
  await expect(page.getByRole('group', { name: 'Medicine 1' })).toHaveCount(0);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.join()).not.toMatch(/7 days|quantity|21/);

  // Agreed once, so the next time it listens at once.
  await button(page, 'Add medicines by voice').click();
  await expect(button(page, 'Stop listening')).toBeVisible();
});

test('names that sound alike and missing strengths are asked, never guessed', async ({ page }) => {
  await start(page);
  await button(page, 'Use the microphone').click();
  await say(page, 'hydralazine 25 mg one tablet three times a day');
  await expect(heard(page).getByText('These sound alike. Which one?')).toBeVisible();
  await expect(button(page, 'Answer the question first')).toBeDisabled();
  await say(page, 'losartan once a day');
  await expect(heard(page).nth(1).getByText('What strength?')).toBeVisible();
  await expect(page.getByText('2 medicines need an answer.')).toBeVisible();
  await button(page, 'Hydroxyzine').click();
  await expect(heard(page).first()).toContainText('Hydroxyzine');
  // The one that is clear can go ahead.
  await button(page, 'Add 1 medicine').click();
  await expect(heard(page)).toHaveCount(1);
  await button(page, '50 mg').click();
  await button(page, 'Add 1 medicine').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Medicine 1' })).toContainText('Hydroxyzine');
  await expect(page.getByRole('group', { name: 'Medicine 2' })).toContainText('50 mg');
});

test('another name for the same medicine is found through SNOMED CT', async ({ page }) => {
  await start(page);
  await button(page, 'Use the microphone').click();
  await say(page, 'acetaminophen 500 mg one tablet every 6 hours');
  await expect(heard(page).first()).toContainText('Paracetamol');
  await expect(heard(page).first()).toContainText('“acetaminophen” is the same medicine');
});

test('without the terminology server it says so, and goes on with the FDA list', async ({ page }) => {
  await start(page, { server: false });
  await button(page, 'Use the microphone').click();
  await say(page, 'metformin 500 mg tablet twice a day');
  await expect(heard(page).first()).toContainText('SNOMED CT could not be reached');
  await button(page, 'Add 1 medicine').click();
  await expect(page.getByRole('group', { name: 'Medicine 1' })).toContainText('Metformin');
});

test('typing works where the browser cannot listen, and closing asks before anything is lost', async ({ page }) => {
  await start(page, { speech: false });
  await expect(button(page, 'Start listening')).toHaveCount(0);
  await page.getByLabel(/^Type, or use the microphone/).fill('losartan 50 mg 1 tablet once a day');
  await page.keyboard.press('Enter');
  await expect(heard(page)).toHaveCount(1);
  await button(page, 'Close').click();
  await page.getByRole('alertdialog', { name: 'Discard 1 medicine?' }).getByRole('button', { name: 'Cancel' }).click();
  await expect(heard(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await button(page, 'Discard').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a blocked microphone is explained, with typing in its place', async ({ page }) => {
  await start(page);
  await button(page, 'Use the microphone').click();
  await page.evaluate(() => (window as unknown as { fail: (error: string) => void }).fail('not-allowed'));
  await expect(page.getByText(/microphone is blocked/)).toBeVisible();
  await expect(page.getByLabel(/^Type, or use the microphone/)).toBeVisible();
});

test('the page may use the microphone', async ({ request }) => {
  expect((await request.get('/')).headers()['permissions-policy']).toContain('microphone=(self)');
});
