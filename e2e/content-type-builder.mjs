import { assert, BASE, selectOption, SHOTS, signUp, step } from './support.mjs';

async function waitForOrder(page, expected) {
  await page.waitForFunction((labels) => {
    const list = document.querySelector('[role="list"][aria-labelledby="fields-heading"]');
    const items = [...(list?.querySelectorAll(':scope > [role="listitem"]') ?? [])];
    const shown = items.map((item) => item.querySelector('button')?.textContent?.trim());
    return JSON.stringify(shown) === JSON.stringify(labels);
  }, expected);
}

async function drag(page, source, target, where) {
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  assert(from && to, 'both drag ends are on screen');
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 8, y + 8, { steps: 4 });
  const targetY = where === 'above' ? to.y + 6 : to.y + to.height - 6;
  await page.mouse.move(to.x + to.width / 2, targetY, { steps: 20 });
  await page.mouse.move(to.x + to.width / 2, targetY + (where === 'above' ? 1 : -1), { steps: 2 });
  if (where === 'below') {
    const grown = await target.boundingBox();
    if (grown) await page.mouse.move(grown.x + grown.width / 2, grown.y + grown.height - 6, { steps: 4 });
  }
  await page.mouse.up();
}

const typesLoaded = (page) =>
  page.waitForResponse((r) => r.url().includes('/api/v1/content-types') && r.request().method() === 'GET');

export async function contentTypeBuilderFlow(browser, watchPage) {
  const stamp = Date.now();
  const typeName = `Service order ${stamp}`;
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await context.newPage();
  watchPage(page, 'builder');

  step('sign up a throwaway tenant for the builder');
  await signUp(page, {
    tenant: `E2E Builder ${stamp}`,
    name: 'Bea Builder',
    email: `e2e-builder-${stamp}@example.test`,
    password: 'E2ePassw0rd!',
  });

  const canvas = page.getByRole('list', { name: 'Fields', exact: true });
  const card = (label) =>
    canvas.getByRole('listitem').filter({ has: page.getByRole('button', { name: label, exact: true }) });
  const label = page.getByLabel('Label');
  const key = page.getByRole('textbox', { name: 'Key', exact: true });
  const keyIs = (expected) => key.filter({ hasText: new RegExp(`^\\s*${expected}\\s*$`) }).waitFor();
  const addFromPalette = async (name) => {
    await page.getByRole('button', { name: `Add ${name} field`, exact: true }).click();
    await page.locator('#field-label:focus').waitFor();
  };
  const selectCard = async (name) => {
    await card(name).getByRole('button', { name, exact: true }).click();
    await page.waitForFunction((value) => document.getElementById('field-label')?.value === value, name);
  };

  step('palette: generated keys, a repeated label and a label without Latin letters');
  await page.goto(`${BASE}/content-types/new`);
  await page.getByLabel('Name', { exact: true }).fill(typeName);
  await label.fill('Invoice date');
  await keyIs('invoiceDate');
  await addFromPalette('Date');
  await label.fill('Invoice date');
  await keyIs('invoiceDate2');
  await addFromPalette('Text');
  await label.fill('تاريخ');
  await keyIs('field1');

  step('palette: the seven newer field types, one of them dragged onto the canvas');
  await addFromPalette('Phone');
  await label.fill('Contact phone');
  await keyIs('contactPhone');
  await addFromPalette('Date and time');
  await label.fill('Meeting');
  await keyIs('meeting');
  await drag(page, page.getByRole('button', { name: 'Add Time field', exact: true }), canvas, 'below');
  await card('Untitled field').getByText('Time', { exact: false }).first().waitFor();
  await label.fill('Opens at');
  await keyIs('opensAt');
  await addFromPalette('Currency');
  await label.fill('Amount');
  await keyIs('amount');
  await page.getByLabel('Currency code').fill('EUR');
  await addFromPalette('Percentage');
  await label.fill('Share');
  await keyIs('share');
  await addFromPalette('Radio buttons');
  await label.fill('Priority');
  await keyIs('priority');
  await page.getByLabel('Options (comma separated)').fill('Low, High');
  await addFromPalette('Checkboxes');
  await label.fill('Channels');
  await keyIs('channels');
  await page.getByLabel('Options (comma separated)').fill('Mail, Web');
  const built = [
    'Invoice date',
    'Invoice date',
    'تاريخ',
    'Contact phone',
    'Meeting',
    'Opens at',
    'Amount',
    'Share',
    'Priority',
    'Channels',
  ];
  await waitForOrder(page, built);

  step('reorder by drag, then by the Move up button');
  await drag(page, card('Channels').getByTitle('Drag to reorder'), card('Priority'), 'above');
  const dragged = [...built.slice(0, 8), 'Channels', 'Priority'];
  await waitForOrder(page, dragged);
  await card('Amount').getByRole('button', { name: 'Move up' }).click();
  const moved = [...built.slice(0, 5), 'Amount', 'Opens at', 'Share', 'Channels', 'Priority'];
  await waitForOrder(page, moved);

  step('the Preview tab shows the record form people will fill in');
  await page.getByRole('tab', { name: 'Preview' }).click();
  const preview = page.getByRole('tabpanel', { name: 'Preview' });
  await preview.getByRole('radiogroup', { name: 'Priority' }).waitFor();
  await preview.getByRole('group', { name: 'Channels' }).getByRole('checkbox', { name: 'Web' }).waitFor();
  await page.screenshot({ path: `${SHOTS}builder-preview.png`, fullPage: true });
  await page.getByRole('tab', { name: 'Fields' }).click();
  await waitForOrder(page, moved);
  await page.screenshot({ path: `${SHOTS}builder.png`, fullPage: true });

  step('save: the saved order is the canvas order');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForURL(/\/content-types\/[0-9a-f]{24}$/);
  await page.getByRole('heading', { level: 1, name: `Edit ${typeName}` }).waitFor();
  await page.getByText('schema v1', { exact: true }).waitFor();
  await waitForOrder(page, moved);

  step('a saved key stays when the label changes; the banner names the new schema version');
  await selectCard('Amount');
  await label.fill('Total amount');
  await keyIs('amount');
  await page.getByText('Saving changes creates schema version 2; existing records keep version 1.').waitFor();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('schema v2', { exact: true }).waitFor();
  await page.reload();
  await selectCard('Total amount');
  await keyIs('amount');
  assert(
    (await page.getByText('Saving changes creates schema version').count()) === 0,
    'no banner while the saved type is unchanged',
  );

  step('at phone width the palette is a menu and the builder does not scroll sideways');
  await page.setViewportSize({ width: 390, height: 844 });
  const paletteMenu = page.getByRole('button', { name: 'Add field', exact: true });
  await paletteMenu.waitFor();
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
    'the builder does not scroll sideways at 390px',
  );
  await paletteMenu.click();
  await page.getByRole('menuitem', { name: 'Add Currency field' }).waitFor();
  await page.screenshot({ path: `${SHOTS}builder-390.png`, fullPage: true });
  await page.keyboard.press('Escape');
  await page.getByRole('menuitem', { name: 'Add Currency field' }).waitFor({ state: 'detached' });
  await page.setViewportSize({ width: 1360, height: 900 });

  step('records with a value for every newer type');
  const fillRecord = async (name, { amount, priority, channel }) => {
    const loaded = typesLoaded(page);
    await page.goto(`${BASE}/records/new`);
    await loaded;
    const typeBox = page.getByRole('combobox', { name: 'Content type' });
    await typeBox.waitFor();
    const alreadyChosen = await typeBox
      .filter({ hasText: 'Service order' })
      .waitFor({ timeout: 3_000 })
      .then(
        () => true,
        () => false,
      );
    if (!alreadyChosen) await selectOption(page, 'Content type', typeName);
    await page.getByRole('heading', { name: `${typeName} metadata` }).waitFor();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Contact phone').fill('+1 555 0100');
    await page.getByLabel('Meeting').fill('2026-10-05T09:30');
    await page.getByLabel('Opens at').fill('09:15');
    await page.getByLabel('Total amount').fill(amount);
    await page.getByLabel('Share').fill('12.5');
    await page.getByRole('radiogroup', { name: 'Priority' }).getByRole('radio', { name: priority }).check();
    await page.getByRole('group', { name: 'Channels' }).getByRole('checkbox', { name: channel }).check();
    await page.getByRole('button', { name: 'Create record' }).click();
    await page.waitForURL(/\/records\/[0-9a-f]{24}$/);
    await page.getByText(priority, { exact: true }).first().waitFor();
  };
  await fillRecord('Builder record A', { amount: '0', priority: 'High', channel: 'Web' });
  await fillRecord('Builder record B', { amount: '5', priority: 'Low', channel: 'Mail' });

  step('search finds the record by a currency value of 0 and by a radio value');
  const searchTypes = typesLoaded(page);
  await page.goto(`${BASE}/search`);
  await searchTypes;
  await selectOption(page, 'Content type', typeName);
  const moreFilters = page.getByRole('button', { name: /^More filters/ });
  if ((await moreFilters.getAttribute('aria-expanded')) !== 'true') await moreFilters.click();
  const more = page.getByRole('group', { name: 'More filters' });
  await selectOption(page, 'Metadata field', 'Total amount');
  await more.getByLabel('Value').fill('0');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByText('1 record', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Builder record A', exact: true }).waitFor();
  assert(
    (await page.getByRole('link', { name: 'Builder record B', exact: true }).count()) === 0,
    'a currency filter of 0 does not match 5',
  );
  await selectOption(page, 'Metadata field', 'Priority');
  await selectOption(page, 'Value', 'High');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('list', { name: 'Active filters' }).getByText('Priority = High').waitFor();
  await page.getByText('1 record', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Builder record A', exact: true }).waitFor();
  assert(
    (await page.getByRole('link', { name: 'Builder record B', exact: true }).count()) === 0,
    'a radio filter of High does not match Low',
  );
  await context.close();
}
