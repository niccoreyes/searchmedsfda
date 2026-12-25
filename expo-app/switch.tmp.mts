import { chromium, webkit } from '@playwright/test';
import { existsSync, writeFileSync } from 'node:fs';
const S = process.argv[2]!, live = 'https://searchmedsfda.vercel.app/';
const run = async (name: string, type: typeof chromium) => {
  const browser = await type.launch(); const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const page = await context.newPage();
  const log = (...a: unknown[]) => console.log(name, ...a);
  await page.goto(live); await page.waitForFunction(() => !!navigator.serviceWorker.controller || true); await page.waitForTimeout(6000);
  log('old app', await page.locator('#rxDate').count());
  await page.evaluate(() => { const p = [...document.querySelectorAll('input')].map((i) => i.id).filter(Boolean); (window as any).ids = p; });
  await page.locator('#ptName, #patientName, #rxPatientName, #patName').first().fill('Maria Santos', { force: true }).catch(async () => log('ids', await page.evaluate(() => (window as any).ids)));
  await page.locator('#saveLocal').first().evaluate((b: any) => b.click()).catch(() => log('no save'));
  await page.waitForTimeout(500);
  const before = await page.evaluate(() => localStorage.getItem('rxBuilderSave_v2')); log('saved', before?.slice(0, 160));
  writeFileSync(`${S}/ready-${name}`, '');
  while (!existsSync(`${S}/go`)) await new Promise((r) => setTimeout(r, 1000));
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e)));
  for (let i = 1; i <= 4; i++) { await page.goto(live); await page.waitForTimeout(5000); const isNew = await page.getByRole('navigation').getByRole('link', { name: /^Labs/ }).count(); log('visit', i, isNew ? 'NEW' : 'old'); if (isNew) break; }
  await page.waitForTimeout(3000);
  log('patient', await page.getByLabel('Patient name').first().inputValue().catch((e) => String(e).slice(0, 100)));
  log('old draft untouched', (await page.evaluate(() => localStorage.getItem('rxBuilderSave_v2'))) === before);
  await page.getByRole('searchbox', { name: 'Search drugs' }).fill('omeprazole'); await page.waitForTimeout(800); log('status', await page.getByRole('listitem').first().innerText().then((t) => t.replace(/\n/g, ' | ')));
  await page.screenshot({ path: `${S}/live-${name}.png` });
  await page.getByRole('link', { name: /^Labs/ }).click(); await page.getByRole('checkbox', { name: 'HbA1c', exact: true }).click(); await page.waitForTimeout(500);
  await page.screenshot({ path: `${S}/live-labs-${name}.png` });
  await context.setOffline(true); await page.reload(); await page.waitForTimeout(3000); log('offline works', await page.getByRole('link', { name: /^Labs/ }).count());
  log('errors', JSON.stringify(errors)); await browser.close();
};
await Promise.all([run('chromium', chromium), run('webkit', webkit)]);
