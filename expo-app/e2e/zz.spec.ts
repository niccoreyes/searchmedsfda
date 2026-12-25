import { test } from '@playwright/test';
test.use({ serviceWorkers: 'block' });
const L: [string,string,string,string,string][] = [
 ['Co-Amoxiclav (Amoxicillin + Potassium Clavulanate)','500 mg/125 mg','Film-Coated Tablet','1 tablet twice a day after meals for 7 days','full'],
 ['Losartan','50 mg','Film-Coated Tablet','1 tablet once a day','days'],
 ['Prednisone','10 mg','Tablet','3 tablets once a day for 3 days, then 2 tablets once a day for 3 days, then 1 tablet once a day for 3 days','taper'],
 ['Tobramycin','3 mg/mL (0.3% w/v)','Ophthalmic Solution (Drops)','1 drop to both eyes four times a day for 7 days','drops'],
 ['Amoxicillin','250 mg/5 mL, 60 mL','Powder for Suspension','1 teaspoon three times a day for 7 days','bottle'],
 ['Cetirizine','5 mg/5 mL','Syrup','1 teaspoon once a day','liquid'],
];
for (const [generic,strength,form,sig,name] of L) test(name, async ({ page }, info) => {
  await page.context().route('https://tx.fhirlab.net/**', (r) => r.fulfill({ status: 503 }));
  await page.goto('/#rx');
  await page.getByLabel('Patient name', { exact: true }).fill('Maria Santos');
  await page.getByRole('button', { name: 'Custom medicine, not in the list' }).click();
  await page.getByLabel('Generic name 1', { exact: true }).fill(generic);
  await page.getByLabel('Strength 1', { exact: true }).fill(strength);
  await page.getByLabel('Form 1', { exact: true }).fill(form);
  await page.getByLabel('Sig 1', { exact: true }).fill(sig);
  await page.getByRole('button', { name: 'Close name' }).click();
  await page.waitForTimeout(900);
  const w = page.viewportSize()!.width;
  const card = page.getByRole('group', { name: 'Medicine 1' });
  await card.screenshot({ path: '/private/tmp/claude-501/-Users-niccoreyes-Github-searchmedsfda/15d95fa5-c67c-486d-ae76-a295f46dd046/scratchpad/quantity/pictures/' + name + '-' + w + '.png' });
  const chip = page.getByRole('group', { name: 'Suggested quantity' }).getByRole('button').last();
  if (await chip.count()) { await chip.click(); await page.waitForTimeout(300); await card.screenshot({ path: '/private/tmp/claude-501/-Users-niccoreyes-Github-searchmedsfda/15d95fa5-c67c-486d-ae76-a295f46dd046/scratchpad/quantity/pictures/' + name + '-tapped-' + w + '.png' }); }
  if (name === 'bottle' || name === 'full') await page.screenshot({ path: '/private/tmp/claude-501/-Users-niccoreyes-Github-searchmedsfda/15d95fa5-c67c-486d-ae76-a295f46dd046/scratchpad/quantity/pictures/' + name + '-page-' + w + '.png', fullPage: true });
});
