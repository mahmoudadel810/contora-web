import { assert, BASE, selectOption, SHOTS, signUp, step, watch } from './support.mjs';

const TOGGLE = 'Suggest field values from uploaded files (AI)';
const DOCUMENT = [
  'INVOICE ACME-AI-001',
  'Supplier: Acme Corp',
  'Total amount: 1250',
  'Thank you for your business.',
].join('\n');

const SETTLED = [
  'AI filled ',
  'Automatic fill is not available right now.',
  'Automatic fill not available for this file type.',
  'Automatic fill failed.',
  'The content type changed; suggestions were not applied.',
];

export async function aiExtractionFlow(browser, failures) {
  const stamp = Date.now();
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await context.newPage();
  watch(page, 'ai', {
    push: (message) => {
      if (!/: 503 .*\/api\/v1\/ai\//.test(message)) failures.push(message);
    },
  });

  step('ai: sign up and create a content type with automatic fill');
  await signUp(page, {
    tenant: `E2E AI Org ${stamp}`,
    name: 'Ada Admin',
    email: `e2e-ai-${stamp}@example.test`,
    password: 'E2ePassw0rd!',
  });
  await page.goto(`${BASE}/content-types/new`);
  await page.getByLabel('Name', { exact: true }).fill('AI Invoice');
  await page.getByLabel('Label').nth(0).fill('Supplier');
  await page.getByLabel('Label').nth(0).blur();
  await page.getByText('Required').nth(0).click();
  await page.getByRole('button', { name: 'Add field' }).click();
  await page.getByLabel('Label').nth(1).fill('Amount');
  await page.getByLabel('Label').nth(1).blur();
  await selectOption(page, 'Type', 'number');
  await page.getByLabel(TOGGLE).check();
  const created = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/api/v1/content-types'),
  );
  await page.getByRole('button', { name: 'Create' }).click();
  const answer = await created;
  if (answer.status() === 400) {
    step('ai: SKIPPED, the server does not know the aiExtraction flag yet');
    await context.close();
    return;
  }
  await page.waitForURL(/\/content-types\/[0-9a-f]{24}$/);
  assert(await page.getByLabel(TOGGLE).isChecked(), 'the toggle is saved on');

  step('ai: pick a text file on the new-record page; the strip appears');
  await page.goto(`${BASE}/records/new`);
  await page.getByLabel('Name', { exact: true }).fill('Invoice ACME-AI-001');
  await selectOption(page, 'Content type', 'AI Invoice');
  const status = page
    .waitForResponse((r) => r.url().endsWith('/api/v1/ai/status'), { timeout: 15_000 })
    .catch(() => null);
  await page.locator('input[type=file]').setInputFiles({
    name: 'acme-ai-001.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(DOCUMENT),
  });
  const strip = page.getByRole('region', { name: 'Automatic fill' });
  await strip.waitFor();
  const statusAnswer = await status;
  const enabled =
    statusAnswer !== null &&
    statusAnswer.ok() &&
    (await statusAnswer.json().catch(() => ({}))).enabled === true;
  await page.waitForFunction(
    (texts) => {
      const region = document.querySelector('section[aria-label="Automatic fill"]');
      const text = region?.textContent ?? '';
      return texts.some((t) => text.includes(t));
    },
    SETTLED,
    { timeout: 120_000 },
  );
  const stripText = (await strip.textContent()) ?? '';
  const reviewed = stripText.includes('AI filled ');

  if (!enabled) {
    step('ai: without AI the strip says it is not available');
    assert(
      stripText.includes('Automatic fill is not available right now.'),
      `the not-available text shows without AI (got "${stripText.trim()}")`,
    );
  } else if (reviewed) {
    step('ai: the strip reviews the suggestions; Accept all applies the low ones');
    assert(stripText.includes('Check them before saving.'), 'the ready text asks for a check');
    assert(stripText.includes('Suggested by AI (Azure OpenAI)'), 'the strip names the provider');
    const accept = page.getByRole('button', { name: /^Accept \d+ low-confidence suggestions?$/ });
    if ((await accept.count()) > 0) {
      await accept.click();
      await accept.waitFor({ state: 'detached' });
    }
  } else {
    step(`ai: AI is configured but the strip says "${stripText.trim()}" (tenant off or provider)`);
  }

  step('ai: at 360 × 740 the strip is one row with an overflow menu and nothing scrolls sideways');
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole('button', { name: 'Menu', exact: true }).waitFor();
  await page.waitForFunction(() => document.documentElement.scrollWidth <= 360);
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= 360),
    'the new-record page does not scroll sideways at 360px',
  );
  const more = page.getByRole('button', { name: 'Automatic fill actions' });
  if ((await more.count()) > 0) {
    const [row, menu] = await Promise.all([
      strip.locator('[role="status"]').boundingBox(),
      more.boundingBox(),
    ]);
    assert(menu.height >= 44 && menu.width >= 44, 'the overflow menu is a 44 px target');
    const sameRow = row.y < menu.y + menu.height && menu.y < row.y + row.height;
    assert(sameRow, 'status and menu share a row');
    await more.click();
    await page.getByRole('menuitem').first().waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('menuitem').first().waitFor({ state: 'detached' });
  }
  const chip = page.locator('app-ai-field-mark button.chip').first();
  if ((await chip.count()) > 0) {
    await chip.click();
    const sheet = page.locator('mat-bottom-sheet-container');
    await sheet.getByText('From the document:').waitFor();
    await sheet.getByRole('button', { name: 'Close' }).click();
    await sheet.waitFor({ state: 'detached' });
  }
  await page.screenshot({ path: `${SHOTS}ai-review-360.png`, fullPage: true });
  await page.setViewportSize({ width: 1360, height: 900 });

  step(reviewed ? 'ai: save the reviewed record through confirm' : 'ai: save the record normally');
  const supplier = page.locator('mat-form-field').filter({ hasText: 'Supplier' }).locator('input');
  if ((await supplier.inputValue()) === '') await supplier.fill('Acme Corp');
  const supplierValue = await supplier.inputValue();
  await page.getByRole('button', { name: 'Create record' }).click();
  await page.waitForURL(/\/records\/[0-9a-f]{24}$/);
  await page.getByText(supplierValue, { exact: true }).first().waitFor();
  assert(
    (await page.locator('app-file-preview pre').textContent())?.includes('Supplier: Acme Corp'),
    'the record keeps the uploaded file',
  );

  await context.close();
}
