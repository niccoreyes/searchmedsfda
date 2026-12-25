import { test } from '@playwright/test';
test('live', async ({ page }) => {
  await page.goto('/#rx');
  await page.getByRole('button', { name: 'Custom medicine, not in the list' }).click();
  for (const [g, f, s] of [['Amoxicillin','Capsule','1 cap tid x 7d'],['Losartan','Tablet','1 tab od am'],['Paracetamol','Tablet','1-2 tabs q6h prn for fever x 3 days'],['Tobramycin','Eye drops','1 gtt ou qid x 7 days'],['Omeprazole','Capsule','1 cap bid ac x 2 wks'],['Amoxicillin','Capsule','1 cap qid pc hs x 5 days']]) {
    await page.getByLabel('Generic name 1', { exact: true }).fill(g!);
    await page.getByLabel('Form 1', { exact: true }).fill(f!);
    await page.getByLabel('Sig 1', { exact: true }).fill(s!);
    await page.waitForTimeout(6000);
    console.log(s, '=>', await page.getByRole('group', { name: 'Suggestions for sig 1' }).allInnerTexts());
  }
});
