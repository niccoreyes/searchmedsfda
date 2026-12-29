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
async function start(page: Page, { server = true, backup = false, speech = true } = {}) {
  const asked: string[] = [];
  await page.context().route(/^https:\/\/tx\.(?:fhirlab\.net|ontoserver\.csiro\.au)\//, (route) => {
    const url = decodeURIComponent(route.request().url().replaceAll('+', ' '));
    if (!url.includes('$expand')) return route.fulfill({ json: { resourceType: 'CodeSystem', version: '2026.12.10.0810', count: 65476 }, headers: cors });
    asked.push(url);
    if (!(url.startsWith('https://tx.fhirlab.net/') ? server : backup)) return route.fulfill({ status: 503, headers: cors });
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
    // All results of the session at once, for services that repeat themselves.
    scope.results = (list: [string, boolean, number][]) => now!.onresult({ results: list.map(([transcript, isFinal, confidence]) => Object.assign([{ transcript, confidence }], { isFinal })) });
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

const results = (page: Page, ...list: [string, boolean, number][]) => page.evaluate((list) => (window as unknown as { results: (list: unknown) => void }).results(list), list);
const pause = async (page: Page) => {
  const before = await sessions(page);
  await page.evaluate(() => (window as unknown as { pause: () => void }).pause());
  await expect.poll(() => sessions(page)).toBe(before + 1);
};
const sessions = (page: Page) => page.evaluate(() => (window as unknown as { listening: number }).listening);

test('a speech service that repeats itself never adds a medicine twice', async ({ page }) => {
  await start(page);
  await button(page, 'Use the microphone').click();
  const first = 'amoxicillin 500 mg capsule one cap three times a day for seven days quantity 21';
  const second = 'losartan 50 mg tablet one tablet once a day';
  // Unfinished words called final, without confidence, then the whole phrase twice.
  await results(page, ['amox', true, 0]);
  await results(page, ['amoxicillin 500 mg', true, 0]);
  await results(page, [first, true, 0.9]);
  await results(page, [first, true, 0.9], [first, true, 0.9]);
  await pause(page);
  await results(page, [first, true, 0.9]);
  await expect(heard(page)).toHaveCount(1);
  await results(page, [`${first} ${second}`, true, 0.9]);
  await expect(heard(page)).toHaveCount(2);
  await pause(page);
  await results(page, [second, true, 0.9], ['metformin 500 mg tablet twice a day', true, 0.9]);
  await expect(heard(page)).toHaveCount(3);
  await button(page, 'Add 3 medicines').click();
  await expect(page.getByRole('group', { name: /^Medicine \d/ })).toHaveCount(3);
  await expect(page.getByLabel('Sig 1', { exact: true })).toHaveValue('1 cap 3 times a day for 7 days');
});

test('the microphone rests when nothing more is said, and goes on at a tap', async ({ page }) => {
  await page.clock.install();
  await start(page);
  await button(page, 'Use the microphone').click();
  await say(page, 'losartan 50 mg tablet once a day');
  await expect(heard(page)).toHaveCount(1);
  const stop = () => page.evaluate(() => (window as unknown as { pause: () => void }).pause());
  for (let i = 0; i < 8 && (await button(page, 'Stop listening').isVisible()); i++) {
    await stop();
    await page.clock.runFor(400);
  }
  await expect(page.getByText('Paused')).toBeVisible();
  const before = await sessions(page);
  expect(before).toBeLessThanOrEqual(8);
  await page.clock.runFor(120_000);
  expect(await sessions(page)).toBe(before);
  await button(page, 'Start listening').click();
  await say(page, 'metformin 500 mg tablet twice a day');
  await expect(heard(page)).toHaveCount(2);
});

test('words not settled yet are kept when listening is stopped', async ({ page }) => {
  await start(page);
  await button(page, 'Use the microphone').click();
  await say(page, 'losartan 50 mg tablet once a day', false);
  await expect(heard(page)).toHaveCount(0);
  await button(page, 'Stop listening').click();
  await expect(heard(page)).toHaveCount(1);
  await expect(page.getByText('Paused')).toBeVisible();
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

test('many medicines in one breath, misheard and corrected, are all kept', async ({ page }) => {
  await start(page);
  await button(page, 'Use the microphone').click();
  await say(page, 'low sartan 50 mg once a day am load a pin 5 mg no make that 10 mg once a day 500 mg metformin twice a day nor vask 5 mg losartan 50 mg i mean telmisartan 40 mg');
  await expect(heard(page)).toHaveCount(5);
  await expect(heard(page).nth(0)).toContainText('Losartan');
  await expect(heard(page).nth(1)).toContainText('10 mg');
  await expect(heard(page).nth(2)).toContainText('Metformin');
  // Only sounds like the brand, so it is asked, with what is in it.
  await expect(button(page, 'Norvasc (amlodipine)')).toBeVisible();
  await expect(page.getByText('Not used: “losartan 50 mg”.')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Medicine 1', includeHidden: true })).toHaveCount(0);
  await button(page, 'Norvasc (amlodipine)').click();
  await button(page, 'Add 5 medicines').click();
  await expect(page.getByRole('group', { name: /^Medicine \d/ })).toHaveCount(5);

  // Nothing is left of it for the next patient.
  await button(page, 'Add medicines by voice').click();
  await expect(button(page, 'Stop listening')).toBeVisible();
  await expect(heard(page)).toHaveCount(0);
  await expect(page.getByText(/^Not used/)).toHaveCount(0);
});

test('words that are not in the list of medicines are never sent, as they can be the name of a patient', async ({ page }) => {
  const asked = await start(page);
  await button(page, 'Use the microphone').click();
  await say(page, 'next maria santos 500 mg tablet');
  await say(page, 'Juan dela Cruz 50 mg once a day');
  await say(page, 'examplartan 50 mg one tablet once a day');
  await button(page, /^Keep “examplartan”/).click();
  await say(page, 'losartan 50 mg tablet once a day');
  await expect.poll(() => asked.join()).toContain('losartan');
  await expect(heard(page).filter({ hasText: 'Losartan' }).last()).toContainText('In SNOMED CT');
  expect(asked.join()).not.toMatch(/maria|santos|juan|cruz|examplartan/i);
});

test('a name used in other countries is taken for the one in the list, and it says so', async ({ page }) => {
  await start(page);
  await button(page, 'Use the microphone').click();
  await say(page, 'acetaminophen 500 mg one tablet every 6 hours');
  await expect(heard(page).first()).toContainText('Paracetamol');
  await expect(heard(page).first()).toContainText('“acetaminophen” is the same medicine');
});

test('names go nowhere before that was said, nor when it is declined', async ({ page }) => {
  const asked = await start(page);
  await expect(page.getByText(/^The names of the medicines can also be checked with SNOMED CT on the server of FHIRLab/)).toBeVisible();
  const names = page.getByRole('checkbox', { name: /^Check the names of medicines online/ });
  await expect(names).toBeChecked();
  await names.click();
  await button(page, 'Use the microphone').click();
  await say(page, 'losartan 50 mg tablet once a day');
  await expect(heard(page).first()).toContainText('Losartan');
  await expect(heard(page).first()).toContainText('In the FDA list');
  await button(page, 'Add 1 medicine').click();
  await expect(page.getByRole('group', { name: 'Medicine 1' })).toContainText('Losartan');
  // It is remembered, also after the page is loaded again.
  await page.reload();
  await button(page, 'Add medicines by voice').click();
  await expect(button(page, 'Stop listening')).toBeVisible();
  await say(page, 'metformin 500 mg tablet twice a day');
  await expect(heard(page).first()).toContainText('Metformin');
  await expect(names).not.toBeChecked();
  expect(asked).toEqual([]);
  // Allowed later, in the same place.
  await names.click();
  await expect(heard(page).first()).toContainText('In SNOMED CT');
  expect(asked.length).toBeGreaterThan(0);
});

test('when FHIRLab is down the names are checked on the second server, and FHIRLab is left alone for a while', async ({ page }) => {
  const asked = await start(page, { server: false, backup: true });
  await expect(page.getByText(/when that is down, on the one of CSIRO in Australia/)).toBeVisible();
  await button(page, 'Use the microphone').click();
  await say(page, 'metformin 500 mg tablet twice a day');
  await expect(heard(page).first()).toContainText('In SNOMED CT');
  await say(page, 'next losartan 50 mg tablet once a day');
  await expect(heard(page).nth(1)).toContainText('In SNOMED CT');
  expect(asked.filter((url) => url.startsWith('https://tx.fhirlab.net/'))).toHaveLength(1);
  expect(asked.filter((url) => url.includes('url=http://snomed.info/sct/900000000000207008?fhir_vs=ecl/'))).toHaveLength(asked.length - 1);
});

test('a yes that was for FHIRLab alone is asked once more', async ({ page }) => {
  await page.addInitScript(() => localStorage.getItem('rx-expo-voice-names') ?? localStorage.setItem('rx-expo-voice-names', 'yes'));
  const asked = await start(page);
  await expect(page.getByText(/^The names of the medicines can also be checked/)).toBeVisible();
  expect(asked).toEqual([]);
  await button(page, 'Use the microphone').click();
  await page.reload();
  await button(page, 'Add medicines by voice').click();
  await expect(button(page, 'Stop listening')).toBeVisible();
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
  await expect(page.getByText(/^The names of the medicines can also be checked/)).toBeVisible();
  await button(page, 'Continue').click();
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
