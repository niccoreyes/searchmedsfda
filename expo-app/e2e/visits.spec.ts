/** What the counting of visits is told, on the live addresses. Made-up people only. */
import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
// Fonts may still be on their way when a test is done.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

/** Stands in for the host's script: keeps what it was handed, and what it would read of the page. */
const SCRIPT = (name: string) => `
  (window.told ??= []).push({ name: '${name}', src: document.currentScript.getAttribute('src'), soft: document.currentScript.dataset.softNavs, referrer: document.referrer });
  window.clean ??= {}; window.${name}q.forEach(([what, how]) => what === 'beforeSend' && (window.clean.${name} = how));
`;

async function live(page: Page, baseURL: string, scripts: 'answer' | 'blocked') {
  const asked: string[] = [];
  await page.route('https://rxbuilder.vercel.app/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/_vercel/')) {
      asked.push(url.href);
      if (scripts === 'blocked') return route.abort('blockedbyclient');
      return route.fulfill({ contentType: 'application/javascript', body: SCRIPT(url.pathname.includes('speed') ? 'si' : 'va') });
    }
    return route.fulfill({ response: await route.fetch({ url: baseURL + url.pathname }) });
  });
  await page.route('https://tx.fhirlab.net/**', (route) => route.fulfill({ status: 503, body: '' }));
  return asked;
}

test('both counters get the plain address and the site of the referrer, and never ask again', async ({ page, baseURL }) => {
  const asked = await live(page, baseURL!, 'answer');
  await page.goto('https://rxbuilder.vercel.app/?utm_source=film#rx', { referer: 'https://l.instagram.com/?u=secret' });
  await expect.poll(() => page.evaluate(() => (window as any).told?.length)).toBe(2);
  const told = await page.evaluate(() => (window as any).told);
  for (const one of told) expect(['', 'https://l.instagram.com/']).toContain(one.referrer);
  expect(told.find((one: any) => one.name === 'si').soft).toBe('false');
  await page.getByLabel('Patient name', { exact: true }).fill('Maria Santos');
  expect(await page.evaluate(() => ['va', 'si'].map((name) => (window as any).clean[name]({ type: 'pageview', url: location.href })))).toEqual(
    ['pageview', 'pageview'].map((type) => ({ type, url: 'https://rxbuilder.vercel.app/' })),
  );
  expect(asked.map((url) => new URL(url).pathname).sort()).toEqual(['/_vercel/insights/script.js', '/_vercel/speed-insights/script.js']);
});

test('with the counters blocked the app works as before', async ({ page, baseURL }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => !/ResizeObserver loop/.test(String(error)) && problems.push(String(error)));
  const asked = await live(page, baseURL!, 'blocked');
  await page.addInitScript(() => localStorage.setItem('rx-expo-tour', 'seen'));
  await page.goto('https://rxbuilder.vercel.app/');
  await expect.poll(() => asked.length).toBe(2);
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('amlodipine');
  await expect(page.getByRole('listitem').first()).toContainText(/amlodipine/i);
  await expect(page.getByText(/could not start/)).toHaveCount(0);
  expect(problems).toEqual([]);
});

for (const [what, given] of [
  ['opened from a record system', 'iss=https://ehr.example/fhir&launch=secret-launch'],
  ['back from its sign-in page', 'code=secret-code&state=secret-state'],
]) {
  test(`${what}, no code reaches the counters`, async ({ page, baseURL }) => {
    const asked = await live(page, baseURL!, 'answer');
    await page.route('https://ehr.example/**', (route) => route.abort());
    await page.goto(`https://rxbuilder.vercel.app/ehr.html?${given}`);
    await expect(page.getByRole('navigation').first()).toBeVisible();
    await page.waitForTimeout(1000);
    expect(page.url()).toContain('/ehr.html');
    expect(asked).toEqual([]);
  });
}

test('no name of an element holds anything of the patient, the medicine or the search', async ({ page }) => {
  await page.goto('/');
  const names = new Set<string>();
  const look = async () => (await page.evaluate(() => [...document.querySelectorAll('*')].flatMap((element) => [element.id, ...element.classList]))).forEach((name) => names.add(name));
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('amlodipine');
  const card = page.getByRole('listitem').filter({ hasText: /amlodipine/i }).first();
  await expect(card).toBeVisible();
  const number = /DRP?-?\s?[\w-]+/.exec(await card.innerText())![0];
  await look();
  await card.getByRole('button', { name: /^Add/ }).first().click();
  await look();
  if (test.info().project.name.endsWith('phone')) await page.getByRole('tab', { name: /^Prescription/ }).click();
  await page.getByLabel('Patient name', { exact: true }).fill('Maria Santos');
  await page.getByLabel('Patient address', { exact: true }).fill('12 Example Street');
  await page.getByLabel('Sig 1', { exact: true }).fill('1 tab od');
  await look();
  await page.getByRole('combobox', { name: 'Find by name' }).fill('losartan');
  await expect(page.getByRole('option', { name: /losartan/i }).first()).toBeVisible();
  await look();
  expect(names.size).toBeGreaterThan(50);
  const words = ['maria', 'santos', 'example', 'amlodipine', 'losartan', 'tab od', number.toLowerCase(), number.replace(/\D/g, '')];
  expect([...names].filter((name) => words.some((word) => name.toLowerCase().includes(word)))).toEqual([]);
});
