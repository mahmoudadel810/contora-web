import { readFileSync } from 'node:fs';
import { assert, BASE, dashboardShown, prompt, selectOption, SHOTS, signIn, signUp, step } from './support.mjs';

const subfolder = (page, name) =>
  page.getByRole('region', { name: 'Subfolders' }).getByRole('link', { name, exact: true });

async function phoneWidth(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Menu', exact: true }).waitFor();
  await page.waitForFunction(
    () => parseFloat(getComputedStyle(document.querySelector('mat-sidenav-content')).marginLeft) === 0,
  );
}

const SECURITY_EVENT_LABELS = [
  'Sign in failed',
  'Token reuse detected',
  'Access denied',
  'Access granted',
  'Access revoked',
  'Password changed',
  'Member role changed',
  'Member removed',
  'Member suspended',
  'Member reactivated',
  'Session revoked',
];

export async function coreFlow(browser, failures, watchPage) {
  const stamp = Date.now();
  const email = `e2e-admin-${stamp}@example.test`;
  const password = 'E2ePassw0rd!';
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1360, height: 900 } });
  const page = await context.newPage();
  watchPage(page, 'admin');

  step('sign up creates a tenant');
  await signUp(page, { tenant: `E2E Org ${stamp}`, name: 'Ada Admin', email, password });
  await page.getByText('Welcome, Ada Admin').waitFor();

  step('the first Tab stop skips to the main content');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  assert(await skip.evaluate((el) => el === document.activeElement), 'skip link is the first Tab stop');
  await page.keyboard.press('Enter');
  assert(
    (await page.evaluate(() => document.activeElement?.id)) === 'main-content',
    'skip link moves focus to the main content',
  );
  assert(!page.url().includes('#'), 'skip link does not change the URL');

  step('create a content type with typed fields, required flag and default');
  await page.goto(`${BASE}/content-types/new`);
  await page.getByLabel('Name', { exact: true }).fill('Invoice');
  await page.getByLabel('Label').fill('Supplier');
  await page.getByLabel('Label').blur();
  await page.getByText('Required').nth(0).click();
  await page.getByRole('button', { name: 'Add Number field' }).click();
  await page.locator('#field-label:focus').waitFor();
  await page.getByLabel('Label').fill('Amount');
  await page.getByLabel('Label').blur();
  await page.getByRole('button', { name: 'Add Dropdown field' }).click();
  await page.locator('#field-label:focus').waitFor();
  await page.getByLabel('Label').fill('Status');
  await page.getByLabel('Label').blur();
  await page.getByLabel('Options (comma separated)').fill('Open, Paid');
  await selectOption(page, 'Default value', 'Open');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForURL(/\/content-types\/[0-9a-f]{24}$/);
  await page.getByText('schema v1', { exact: true }).waitFor();

  step('edit the content type (schema v2)');
  await page.getByRole('button', { name: 'Add Date field' }).click();
  await page.locator('#field-label:focus').waitFor();
  await page.getByLabel('Label').fill('Due date');
  await page.getByLabel('Label').blur();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('schema v2', { exact: true }).waitFor();

  step('create, nest and rename folders');
  await page.goto(`${BASE}/repository`);
  await page.getByRole('button', { name: 'New folder' }).click();
  await prompt(page, 'Folder name', 'Finance', 'Create');
  await subfolder(page, 'Finance').click();
  await page.getByRole('heading', { level: 1, name: 'Finance', exact: true }).waitFor();
  await page.getByRole('button', { name: 'New folder' }).click();
  await prompt(page, 'Folder name', 'Invoces', 'Create');
  await page.locator('.folder', { hasText: 'Invoces' }).getByRole('button', { name: 'Folder actions' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await prompt(page, 'Folder name', 'Invoices', 'Save');
  await subfolder(page, 'Invoices').click();
  await page.getByRole('heading', { level: 1, name: 'Invoices', exact: true }).waitFor();
  assert(
    (await page.getByRole('navigation', { name: 'Folder path' }).getByRole('link').allTextContents())
      .map((t) => t.trim())
      .join(' / ') === 'Repository / Finance',
    'the breadcrumb lists the folders above this one',
  );

  step('a sub-folder has Back to its parent, up to the Repository, which has none');
  await page.getByRole('link', { name: 'Back to Finance' }).click();
  await page.getByRole('heading', { level: 1, name: 'Finance', exact: true }).waitFor();
  await page.getByRole('link', { name: 'Back to Repository' }).click();
  await page.getByRole('heading', { level: 1, name: 'Repository', exact: true }).waitFor();
  assert((await page.getByRole('link', { name: /^Back to / }).count()) === 0, 'the Repository has no Back');
  await subfolder(page, 'Finance').click();
  await subfolder(page, 'Invoices').click();
  await page.getByRole('heading', { level: 1, name: 'Invoices', exact: true }).waitFor();

  step('the folder tree beside the folder shows the path to it and navigates');
  const tree = page.getByRole('navigation', { name: 'Folder tree' });
  const treeLink = (name) => tree.getByRole('link', { name, exact: true });
  await treeLink('Invoices').waitFor();
  assert((await treeLink('Invoices').getAttribute('aria-current')) === 'page', 'the tree marks the current folder');
  await treeLink('Repository').click();
  await page.getByRole('heading', { level: 1, name: 'Repository', exact: true }).waitFor();
  assert((await treeLink('Repository').getAttribute('aria-current')) === 'page', 'the tree follows the folder shown');
  await treeLink('Invoices').waitFor();
  await tree.getByRole('button', { name: 'Collapse Finance' }).click();
  await treeLink('Invoices').waitFor({ state: 'detached' });
  await tree.getByRole('button', { name: 'Expand Finance' }).click();
  await treeLink('Finance').click();
  await page.getByRole('heading', { level: 1, name: 'Finance', exact: true }).waitFor();
  await subfolder(page, 'Invoices').waitFor();
  assert((await page.getByRole('heading', { name: 'Records', exact: true }).count()) === 0, 'no empty Records section');
  assert((await page.getByText('This folder is empty').count()) === 0, 'no empty card next to subfolders');
  await treeLink('Invoices').click();
  await page.getByRole('heading', { level: 1, name: 'Invoices', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'This folder is empty' }).waitFor();
  await page.screenshot({ path: `${SHOTS}folder-tree.png`, fullPage: true });

  step('at phone width the folder tree is a section that opens on demand');
  await phoneWidth(page);
  const treeToggle = page.getByRole('button', { name: 'Folder tree', exact: true });
  await treeToggle.waitFor();
  assert((await treeToggle.getAttribute('aria-expanded')) === 'false', 'the tree starts closed on phones');
  assert((await tree.count()) === 0, 'no tree until asked for');
  await treeToggle.click();
  await treeLink('Finance').click();
  await page.getByRole('heading', { level: 1, name: 'Finance', exact: true }).waitFor();
  assert((await treeToggle.getAttribute('aria-expanded')) === 'false', 'the tree closes after moving to a folder');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'the folder page does not scroll sideways at 390px');
  await treeToggle.click();
  await treeLink('Invoices').click();
  await page.getByRole('heading', { level: 1, name: 'Invoices', exact: true }).waitFor();
  await page.setViewportSize({ width: 1360, height: 900 });

  step('create a record with metadata, a file and a tag');
  await page.getByRole('link', { name: 'New record' }).click();
  await page.waitForURL(/\/records\/new\?folderId=/);
  await page.getByText('Repository / Finance / Invoices').waitFor();
  await page.getByLabel('Name', { exact: true }).fill('Invoice ACME-001');
  await page.getByLabel('Supplier').fill('Acme Corp');
  await page.getByLabel('Amount').fill('1250');
  await page.getByPlaceholder('Add a tag…').fill('urgent');
  await page.getByPlaceholder('Add a tag…').press('Enter');
  await page.locator('input[type=file]').setInputFiles({ name: 'acme-001.txt', mimeType: 'text/plain', buffer: Buffer.from('ACME-001 version one') });
  await page.getByLabel('Version comment').fill('Scanned original');
  await page.getByRole('button', { name: 'Create record' }).click();
  await page.waitForURL(/\/records\/[0-9a-f]{24}$/);
  await page.getByText('Acme Corp').waitFor();
  const recordUrl = page.url();
  await page.waitForFunction(() => document.title === 'Invoice ACME-001 · Contora');
  assert((await page.locator('app-file-preview pre').textContent()) === 'ACME-001 version one', 'inline preview shows v1');
  await page.getByRole('navigation', { name: 'Folder path' }).getByRole('link', { name: 'Invoices', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: 'Invoices', exact: true }).waitFor();
  const newRow = page.getByRole('row').filter({ hasText: 'Invoice ACME-001' });
  await newRow.getByRole('img', { name: 'Text document', exact: true }).waitFor();
  await newRow.getByRole('img', { name: 'Version 1', exact: true }).waitFor();
  assert(
    (await newRow.getByRole('link', { name: 'Invoice ACME-001', exact: true }).count()) === 1,
    'the tile sits beside the record link, which keeps its name',
  );
  await page.goto(recordUrl);
  await page.getByText('Acme Corp').waitFor();

  step('upload a new file version and a metadata version');
  await page.getByRole('button', { name: 'Upload new version' }).click();
  await page.locator('mat-dialog-container input[type=file]').setInputFiles({ name: 'acme-001-v2.txt', mimeType: 'text/plain', buffer: Buffer.from('ACME-001 corrected scan') });
  await page.locator('mat-dialog-container').getByLabel('Comment').fill('Corrected scan');
  await page.getByRole('button', { name: 'Create version' }).click();
  await page.getByText('Version 2 created').waitFor();
  await page.getByRole('button', { name: 'Edit metadata' }).click();
  await page.locator('mat-dialog-container').getByLabel('Amount').fill('1300');
  await selectOption(page, 'Status', 'Paid');
  await page.locator('mat-dialog-container').getByLabel('Due date').fill('2026-10-15');
  await page.locator('mat-dialog-container').getByLabel('Comment').fill('Marked paid');
  await page.getByRole('button', { name: 'Create version' }).click();
  await page.getByText('Version 3 created').waitFor();
  await page.getByRole('cell', { name: 'v3 current' }).waitFor();

  step('compare versions');
  await page.getByRole('button', { name: 'Compare versions' }).click();
  await page.locator('app-compare-dialog tr.changed').first().waitFor();
  const changed = await page.locator('app-compare-dialog tr.changed td:first-child').allTextContents();
  assert(changed.includes('Status') && changed.includes('Amount'), `v2→v3 changes Status and Amount (got ${changed})`);
  await page.getByRole('button', { name: 'Close' }).click();

  step('download version 1 and restore it');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download version' }).last().click();
  const saved = `${SHOTS}downloaded-v1.txt`;
  await (await downloadPromise).saveAs(saved);
  assert(readFileSync(saved, 'utf8') === 'ACME-001 version one', 'v1 download has v1 content');
  await page.getByRole('button', { name: 'Restore version' }).last().click();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await page.getByRole('cell', { name: 'v4 current' }).waitFor();
  assert((await page.locator('table tr.mat-mdc-row').count()) === 4, 'history has four versions');
  await page.screenshot({ path: `${SHOTS}record.png`, fullPage: true });

  step('version actions line up, and at phone width the history stacks into cards');
  const history = page.getByRole('table', { name: 'Version history' });
  const restoreX = async (n) => (await history.getByRole('button', { name: `Restore version ${n}` }).boundingBox()).x;
  assert((await restoreX(1)) === (await restoreX(2)), 'Restore lines up in rows with and without Compare');
  await phoneWidth(page);
  const v1Cell = history.getByRole('cell', { name: 'v1', exact: true });
  await v1Cell.waitFor();
  assert(
    (await v1Cell.evaluate((td) => getComputedStyle(td).display)) !== 'table-cell',
    'a version is a card, not a table row, at 390px',
  );
  for (const name of ['Download version 1', 'View version 1', 'Restore version 1', 'Compare version 2 with the previous one']) {
    const button = history.getByRole('button', { name, exact: true });
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    assert(box && box.x >= 0 && box.x + box.width <= 390, `${name} is on screen at 390px (got ${JSON.stringify(box)})`);
  }
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'the record page does not scroll sideways at 390px');
  await history.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}versions-phone.png`, fullPage: true });
  await page.setViewportSize({ width: 1360, height: 900 });

  step('comment on the record');
  await page.getByLabel('Add a comment').fill('Checked against the bank statement');
  await page.getByRole('button', { name: 'Post comment' }).click();
  await page.getByText('Checked against the bank statement').waitFor();

  step('check out and check in');
  await page.getByRole('button', { name: 'Check out' }).click();
  await page.getByText('Checked out by you').waitFor();
  await page.getByRole('button', { name: 'Check in' }).click();
  await page.getByRole('button', { name: 'Check out' }).waitFor();

  step('star the record and find it under My records');
  await page.getByRole('button', { name: 'Add to favorites' }).click();
  await page.getByRole('button', { name: 'Remove from favorites' }).waitFor();
  await page.getByRole('link', { name: 'My records' }).click();
  await page.locator('mat-nav-list[aria-label="Favorites"]').getByText('Invoice ACME-001').waitFor();
  await page
    .locator('mat-nav-list[aria-label="Recently viewed"]')
    .getByText('Invoice ACME-001')
    .waitFor();
  await page.screenshot({ path: `${SHOTS}my-records.png`, fullPage: true });
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await page.locator('mat-nav-list[aria-label="My favorites"]').getByText('Invoice ACME-001').waitFor();
  await page.getByText('Unread notifications').waitFor();
  const activity = page.locator('section', { has: page.getByRole('heading', { name: 'Recent activity' }) });
  const activityLink = activity.getByRole('link', { name: /Invoice ACME-001/ }).first();
  await activityLink.waitFor();
  assert(recordUrl.endsWith(await activityLink.getAttribute('href')), 'an activity entry links to its record');
  await page.goto(recordUrl);
  await page.getByRole('button', { name: 'Remove from favorites' }).waitFor();

  step('reload keeps the session through the refresh cookie');
  await page.reload();
  await page.getByText('Invoice ACME-001').first().waitFor();

  step('the toolbar search opens the results, also from the search page, and "/" focuses it');
  await page.waitForFunction(() => document.title === 'Invoice ACME-001 · Contora');
  const quick = page.getByRole('searchbox', { name: 'Search records' });
  await page.keyboard.press('/');
  assert(await quick.evaluate((el) => el === document.activeElement), '"/" focuses the toolbar search');
  await page.keyboard.type('acme-001');
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/search\?q=acme-001$/);
  await page.getByText('1 record', { exact: true }).waitFor();
  await page.waitForFunction(() => document.title === 'Search · Contora');
  await page.getByRole('button', { name: /^More filters/ }).click();
  await page.getByRole('button', { name: 'urgent · 1' }).click();
  const quickChips = page.getByRole('list', { name: 'Active filters' });
  await quickChips.getByText('Tag urgent').waitFor();
  await quick.fill('zzqx-nothing');
  await quick.press('Enter');
  await page.getByRole('heading', { name: 'No records match these filters' }).waitFor();
  await quickChips.getByText('Text "zzqx-nothing"').waitFor();
  assert((await quickChips.getByText('Tag urgent').count()) === 0, 'a toolbar search clears the other filters');
  assert(new URL(page.url()).searchParams.get('q') === 'zzqx-nothing', 'the URL carries the new text');
  assert((await page.getByLabel('Name, metadata or file name').inputValue()) === 'zzqx-nothing', 'the page shows the new text');
  await page.goto(recordUrl);
  await page.getByText('Version history').waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Search records' }).click();
  await page.waitForURL(/\/search$/);
  await page.waitForFunction(() => document.activeElement?.getAttribute('formcontrolname') === 'q');
  await page.getByRole('button', { name: /^Account menu, Ada Admin$/ }).waitFor();
  await page.setViewportSize({ width: 1360, height: 900 });

  step('search by keyword and tag, then export CSV');
  await page.goto(`${BASE}/search?tag=urgent`);
  await page.getByText('1 record', { exact: true }).waitFor();
  const csvPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const csvPath = `${SHOTS}export.csv`;
  await (await csvPromise).saveAs(csvPath);
  assert(readFileSync(csvPath, 'utf8').includes('Invoice ACME-001'), 'CSV contains the record');

  step('save the search and run it again from My records');
  await page.getByRole('button', { name: 'Save search' }).click();
  await page.locator('mat-dialog-container').getByLabel('Name').fill('Urgent invoices');
  await page.locator('mat-dialog-container').getByRole('button', { name: 'Save' }).click();
  await page.getByText('Saved "Urgent invoices"').waitFor();
  await page.getByRole('link', { name: 'My records' }).click();
  await page.locator('mat-nav-list[aria-label="Saved searches"]').getByText('Urgent invoices').click();
  await page.waitForURL('**/search?**');
  await page.getByText('1 record', { exact: true }).waitFor();
  assert(
    await page.getByRole('button', { name: 'urgent · 1' }).getAttribute('aria-pressed') === 'true',
    'saved search restores the tag filter',
  );
  const moreFilters = page.getByRole('button', { name: /^More filters/ });
  assert(
    (await moreFilters.getAttribute('aria-expanded')) === 'true',
    'a saved search with a tag opens More filters',
  );

  step('a search without results lists its filters as chips and offers to widen it');
  await page.getByLabel('Name, metadata or file name').fill('zzqx-no-such-record');
  await page.getByRole('button', { name: /Any folder/ }).click();
  await page.locator('mat-dialog-container').getByRole('option', { name: /Finance$/ }).click();
  await page.locator('mat-dialog-container').getByRole('button', { name: 'Select' }).click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('heading', { name: 'No records match these filters' }).waitFor();
  const active = page.getByRole('list', { name: 'Active filters' });
  await active.getByText('Text "zzqx-no-such-record"').waitFor();
  await active.getByText('Tag urgent').waitFor();
  await active.getByText(/^Folder .*Finance and subfolders$/).waitFor();
  await page.screenshot({ path: `${SHOTS}search-empty.png`, fullPage: true });
  await page.getByRole('button', { name: 'Search all folders' }).click();
  await page.getByRole('button', { name: /Any folder/ }).waitFor();
  await page.getByRole('button', { name: 'Search all folders' }).waitFor({ state: 'detached' });
  assert((await active.getByText(/^Folder /).count()) === 0, 'Search all folders drops the folder filter');
  await active.getByText('Text "zzqx-no-such-record"').waitFor();
  await page.getByRole('button', { name: 'Remove filter Text "zzqx-no-such-record"' }).click();
  await page.getByText('1 record', { exact: true }).waitFor();
  assert((await page.getByLabel('Name, metadata or file name').inputValue()) === '', 'removing the text chip empties the text');
  assert((await active.getByText(/^Text /).count()) === 0, 'the removed chip is gone');
  await active.getByText('Tag urgent').waitFor();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await active.waitFor({ state: 'detached' });
  await page.getByText('1 record', { exact: true }).waitFor();
  assert(
    (await page.getByRole('button', { name: 'urgent · 1' }).getAttribute('aria-pressed')) === 'false',
    'Clear filters clears the tags',
  );

  step('More filters: collapse and reopen, filter by a metadata value, then remove its chip');
  await moreFilters.click();
  await page.getByRole('group', { name: 'More filters' }).waitFor({ state: 'detached' });
  assert((await moreFilters.getAttribute('aria-expanded')) === 'false', 'More filters collapses');
  await moreFilters.click();
  await page.getByRole('group', { name: 'More filters' }).getByText('Choose a content type').waitFor();
  await selectOption(page, 'Content type', 'Invoice');
  await selectOption(page, 'Metadata field', 'Status');
  await selectOption(page, 'Value', 'Open');
  await page.getByRole('button', { name: 'More filters (1)' }).waitFor();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await active.getByText('Status = Open').waitFor();
  await active.getByText('Content type Invoice').waitFor();
  await page.getByText('1 record', { exact: true }).waitFor();
  await page.screenshot({ path: `${SHOTS}search-more-filters.png`, fullPage: true });
  await page.getByRole('button', { name: 'Remove filter Status = Open' }).click();
  await page.getByRole('button', { name: 'Remove filter Status = Open' }).waitFor({ state: 'detached' });
  await active.getByText('Content type Invoice').waitFor();
  assert((await page.getByRole('button', { name: /^More filters/ }).textContent()).trim().endsWith('More filters'), 'the toggle no longer counts the metadata filter');
  await page.getByRole('button', { name: 'Remove filter Content type Invoice' }).click();
  await active.waitFor({ state: 'detached' });

  step('pick "Last 7 days" on search: the URL carries from=, a reload keeps it, Esc closes the panel');
  const dateTrigger = page.getByRole('button', { name: /^Updated: / });
  const presets = page.getByRole('listbox', { name: 'Date presets' });
  assert((await dateTrigger.getAttribute('aria-label')) === 'Updated: Any time', 'no dates to begin with');
  await dateTrigger.click();
  await presets.getByRole('option', { name: 'Last 7 days' }).click();
  await presets.waitFor({ state: 'detached' });
  assert((await dateTrigger.getAttribute('aria-label')) === 'Updated: Last 7 days', 'the trigger names the preset');
  await page.getByRole('button', { name: 'More filters (1)' }).waitFor();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.waitForURL(/[?&]from=\d{4}-\d{2}-\d{2}(&|$)/);
  assert(/[?&]to=\d{4}-\d{2}-\d{2}(&|$)/.test(page.url()), 'the URL carries to=');
  await active.getByText('Updated: Last 7 days', { exact: true }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: 'Updated: Last 7 days', exact: true }).waitFor();
  await active.getByText('Updated: Last 7 days', { exact: true }).waitFor();
  await dateTrigger.click();
  await presets.waitFor();
  await page.keyboard.press('Escape');
  await presets.waitFor({ state: 'detached' });
  assert(await dateTrigger.evaluate((el) => el === document.activeElement), 'Esc returns the focus to the trigger');
  await page.setViewportSize({ width: 390, height: 844 });
  await dateTrigger.click();
  const datePanel = page.getByRole('dialog', { name: 'Updated dates' });
  await datePanel.waitFor();
  const panelBox = await datePanel.boundingBox();
  assert(panelBox && panelBox.x >= 0 && panelBox.x + panelBox.width <= 390, 'the date panel fits at 390px');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'search does not scroll sideways at 390px');
  await page.screenshot({ path: `${SHOTS}search-date-range-phone.png` });
  await page.keyboard.press('Escape');
  await datePanel.waitFor({ state: 'detached' });
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await active.waitFor({ state: 'detached' });
  assert(!page.url().includes('from='), 'Clear filters drops the dates from the URL');

  step('the user menu switches to the dark theme, the choice survives a reload, and System follows the OS again');
  const canvas = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert((await page.locator('html').getAttribute('data-theme')) === null, 'the theme follows the system by default');
  assert((await canvas()) === 'rgb(245, 246, 250)', 'a light system shows the light canvas');
  await page.getByRole('button', { name: 'Ada Admin' }).click();
  await page.getByRole('menuitemradio', { name: 'Dark theme' }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  assert((await canvas()) === 'rgb(15, 18, 33)', 'the dark theme shows the dark canvas');
  await page.reload();
  await page.getByRole('button', { name: 'Ada Admin' }).waitFor();
  assert((await page.locator('html').getAttribute('data-theme')) === 'dark', 'the dark theme is remembered through a reload');
  await page.getByRole('button', { name: 'Ada Admin' }).click();
  assert((await page.getByRole('menuitemradio', { name: 'Dark theme' }).getAttribute('aria-checked')) === 'true', 'the menu marks the current theme');
  await page.getByRole('menuitemradio', { name: 'System theme' }).click();
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-theme'));
  assert((await canvas()) === 'rgb(245, 246, 250)', 'System goes back to the light canvas of a light OS');

  step('sign out, then sign back in to the deep link');
  await page.getByRole('button', { name: 'Ada Admin' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.waitForURL('**/sign-in');
  await page.goto(recordUrl);
  await page.waitForURL('**/sign-in?returnUrl=**');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(recordUrl);
  await page.getByText('Version history').waitFor();

  await context.close();
  return { email, password };
}

export async function teamFlow(browser, failures, watchPage, admin) {
  const stamp = Date.now();
  const memberEmail = `e2e-member-${stamp}@example.test`;
  const adminContext = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await adminContext.newPage();
  watchPage(page, 'admin');
  await signIn(page, admin.email, admin.password);

  step('trash and restore a record');
  await page.goto(`${BASE}/search?q=acme`);
  await page.getByRole('link', { name: 'Invoice ACME-001' }).click();
  await page.getByRole('button', { name: 'Record actions' }).click();
  await page.getByRole('menuitem', { name: 'Move to trash' }).click();
  await page.locator('mat-dialog-container').getByRole('button', { name: 'Move to trash' }).click();
  await page.waitForURL(/\/repository\/[0-9a-f]{24}$/);

  step('a failed load says so and offers Retry');
  await page.route('**/api/v1/trash', (route) => route.abort(), { times: 1 });
  await page.goto(`${BASE}/trash`);
  await page.getByRole('alert').getByText('Could not load the trash: Cannot reach the server').waitFor();
  assert(
    (await page.getByText('No trashed records.').count()) === 0 &&
      (await page.getByText('The trash is empty').count()) === 0,
    'no empty message after a failed load',
  );
  assert(
    (await page.getByText('ask an admin').count()) === 0,
    'admins are not told to ask an admin',
  );
  await page.getByRole('button', { name: 'Retry' }).click();
  await page.getByRole('cell', { name: 'Invoice ACME-001' }).waitFor();
  const dangerCheck = () =>
    page.getByRole('button', { name: 'Empty trash' }).evaluate((button) => {
      const probe = document.createElement('span');
      probe.style.background = 'var(--ct-color-danger)';
      document.body.append(probe);
      const expected = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return { actual: getComputedStyle(button).backgroundColor, expected };
    });
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    const { actual, expected } = await dangerCheck();
    assert(actual === expected, `Empty trash uses the danger colour in ${theme} (${actual} vs ${expected})`);
  }
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));

  step('at phone width the trash tables stack into cards and keep their actions on screen');
  await phoneWidth(page);
  const trashedRecords = page.getByRole('table', { name: 'Trashed records' });
  const trashedCell = trashedRecords.getByRole('cell', { name: 'Invoice ACME-001' });
  await trashedCell.waitFor();
  assert(
    (await trashedCell.evaluate((td) => getComputedStyle(td).display)) !== 'table-cell',
    'the trashed record is a card, not a table row, at 390px',
  );
  for (const name of ['Restore record', 'Purge record']) {
    const button = trashedRecords.getByRole('button', { name });
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    assert(box && box.x >= 0 && box.x + box.width <= 390, `${name} is on screen at 390px (got ${JSON.stringify(box)})`);
  }
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
    'the trash does not scroll sideways at 390px',
  );
  await page.screenshot({ path: `${SHOTS}trash-phone.png`, fullPage: true });
  await page.setViewportSize({ width: 1360, height: 900 });

  step('restore the record; an empty trash says so once');
  await page.getByRole('button', { name: 'Restore record' }).click();
  await page.getByRole('heading', { name: 'The trash is empty' }).waitFor();

  step('invite a member');
  await page.goto(`${BASE}/members`);
  await page.getByRole('button', { name: 'Invite someone' }).click();
  const inviteDialog = page.getByRole('dialog', { name: 'Invite someone' });
  await inviteDialog.getByLabel('Email').fill(memberEmail);
  await inviteDialog.getByRole('button', { name: 'Create invitation' }).click();
  await inviteDialog.waitFor({ state: 'detached' });
  const sent = new URL((await page.locator('.link-box code').textContent()).trim());
  const link = `${BASE}${sent.pathname}${sent.search}`;

  step('member accepts in a separate browser');
  const memberContext = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const member = await memberContext.newPage();
  watchPage(member, 'member');
  await member.goto(link);
  await member.getByLabel('Your name').fill('Max Member');
  await member.getByLabel('Choose a password').fill('MemberPassw0rd!');
  await member.getByRole('button', { name: 'Accept and join' }).click();
  await member.waitForURL('**/dashboard');
  const nav = (await member.locator('mat-sidenav a').allTextContents()).join(' ');
  assert(!nav.includes('Members'), 'members do not see the Members page');

  step('the admin gives the member Edit on the root folder (access grants are enforced)');
  await page.goto(`${BASE}/repository`);
  await page.getByRole('button', { name: 'Folder actions' }).first().click();
  await page.getByRole('menuitem', { name: 'Manage access' }).click();
  const rootAccess = page.getByRole('dialog', { name: /^Manage access to / });
  await selectOption(page, 'Member', `Max Member (${memberEmail})`);
  await rootAccess.getByRole('button', { name: 'Give access' }).click();
  const rootLevel = rootAccess.getByRole('combobox', { name: 'Access level for Max Member' });
  await rootLevel.waitFor();
  await rootLevel.click();
  await page.getByRole('option', { name: 'Edit', exact: true }).click();
  await page.getByText(/Max Member can now edit /).waitFor();
  await rootAccess.getByRole('button', { name: 'Close' }).click();
  await rootAccess.waitFor({ state: 'detached' });

  step('member sees a content type as a read-only field list');
  await member.goto(`${BASE}/content-types`);
  await member.getByRole('link', { name: 'Invoice', exact: true }).click();
  await member.waitForURL(/\/content-types\/[0-9a-f]{24}$/);
  const fieldsTable = member.getByRole('table', { name: 'Fields' });
  await fieldsTable.getByRole('cell', { name: 'Supplier', exact: true }).waitFor();
  await fieldsTable.getByRole('cell', { name: 'Options: Open, Paid · Default: Open' }).waitFor();
  assert((await member.getByRole('button', { name: 'Save changes' }).count()) === 0, 'no save for members');
  assert((await member.getByText('Changing fields creates').count()) === 0, 'no schema-version hint for members');
  assert((await member.locator('main input').count()) === 0, 'no disabled form for members');

  step('admin role change asks first; Cancel keeps the role');
  await page.goto(`${BASE}/members`);
  const roleSelect = page.getByRole('combobox', { name: 'Role of Max Member' });
  await roleSelect.click();
  await page.getByRole('option', { name: 'Admin', exact: true }).click();
  const confirmRole = page.locator('mat-dialog-container');
  await confirmRole.getByText('Make Max Member an admin?').waitFor();
  await confirmRole.getByRole('button', { name: 'Cancel' }).click();
  await confirmRole.waitFor({ state: 'detached' });
  assert((await roleSelect.textContent()).includes('Member'), 'the select shows Member again after Cancel');
  assert((await page.getByText('Max Member is now an admin').count()) === 0, 'no role change on Cancel');

  step('at phone width the members list stacks into cards and keeps its actions on screen');
  await page.setViewportSize({ width: 390, height: 844 });
  const phoneControls = [
    ['the role select', page.getByRole('combobox', { name: 'Role of Max Member' })],
    ['the row menu', page.getByRole('button', { name: 'Actions for Max Member' })],
  ];
  for (const [what, control] of phoneControls) {
    await control.scrollIntoViewIfNeeded();
    const box = await control.boundingBox();
    assert(box && box.x >= 0 && box.x + box.width <= 390, `${what} is on screen at 390px (got ${JSON.stringify(box)})`);
  }
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
    'the members page does not scroll sideways at 390px',
  );
  assert(
    await page.getByRole('table', { name: 'Members' }).getByRole('cell', { name: 'Max Member', exact: true }).isVisible(),
    'the stacked members table keeps its table semantics',
  );
  await page.screenshot({ path: `${SHOTS}members-phone.png`, fullPage: true });
  await page.setViewportSize({ width: 1360, height: 900 });

  step('member checks out; admin is blocked, then force-releases');
  await member.goto(`${BASE}/search?q=acme`);
  await member.getByRole('link', { name: 'Invoice ACME-001' }).waitFor();
  await member.getByRole('link', { name: 'Invoice ACME-001' }).click();
  await member.getByRole('button', { name: 'Check out' }).click();
  await member.getByText('Checked out by you').waitFor();
  await page.goto(`${BASE}/search?q=acme`);
  await page.getByRole('link', { name: 'Invoice ACME-001' }).waitFor();
  await page.getByRole('link', { name: 'Invoice ACME-001' }).click();
  await page.getByText('Checked out by Max Member').waitFor();
  assert(await page.getByRole('button', { name: 'Upload new version' }).isDisabled(), 'admin cannot add versions while the member holds the lock');
  await page.getByRole('button', { name: 'Force release' }).click();
  await page.getByRole('button', { name: 'Release', exact: true }).click();
  await page.getByRole('button', { name: 'Check out' }).waitFor();

  step('member is notified that the check-out was released');
  await member.goto(`${BASE}/notifications`);
  await member.getByRole('button', { name: 'Notifications, 1 unread' }).waitFor();
  await member.screenshot({ path: `${SHOTS}notifications.png`, fullPage: true });
  await member.getByText('Ada Admin released your check-out of "Invoice ACME-001"').click();
  await member.waitForURL(/\/records\/[0-9a-f]{24}$/);
  await member.getByRole('button', { name: 'Notifications, 0 unread' }).waitFor();

  step('admin mentions the member in a comment; the member’s bell updates without a reload');
  const memberStream = member.waitForResponse(
    (response) => response.url().includes('/api/v1/notifications/stream') && response.status() === 200,
  );
  await member.goto(`${BASE}/dashboard`);
  await dashboardShown(member);
  await memberStream;
  await member.getByRole('button', { name: 'Notifications, 0 unread' }).waitFor();
  const composer = page.getByLabel('Add a comment');
  await composer.fill('Please double-check the amount, @Max');
  await page.getByRole('option', { name: /Max Member/ }).click();
  await page.getByText('Will notify: Max Member').waitFor();
  assert((await composer.inputValue()) === 'Please double-check the amount, @Max Member ', 'the pick puts the name in the text');
  await page.getByRole('button', { name: 'Post comment' }).click();
  await page.getByText('@Max Member', { exact: true }).waitFor();
  assert((await page.getByText('@{user:').count()) === 0, 'no raw mention token is shown');
  await member.getByRole('button', { name: 'Notifications, 1 unread' }).waitFor({ timeout: 10_000 });
  const toast = member.locator('mat-snack-bar-container');
  await toast.getByText('Ada Admin mentioned you on "Invoice ACME-001"').waitFor();
  await member.screenshot({ path: `${SHOTS}mention-toast.png` });
  await toast.getByRole('button', { name: 'Open' }).click();
  await member.waitForURL(/\/records\/[0-9a-f]{24}\?comment=[0-9a-f]{24}$/);
  await member.locator('.comments').getByText('Please double-check the amount,').waitFor();
  await member.locator('.comments li.highlight').waitFor();
  await member.getByRole('button', { name: 'Notifications, 0 unread' }).waitFor();

  step('audit log: admin sees everything, a member is sent to the dashboard');
  await page.goto(`${BASE}/audit`);
  await page.getByText('Record force released').first().waitFor();
  assert((await page.locator('mat-expansion-panel').count()) === 0, 'no raised panels inside audit rows');
  await page.getByRole('button', { name: /^Details of / }).first().click();
  const details = page.locator('mat-dialog-container');
  await details.getByText('When', { exact: true }).waitFor();
  await details.getByRole('button', { name: 'Close' }).click();
  await details.waitFor({ state: 'detached' });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
    'the audit log does not scroll sideways at 390px',
  );
  await page.getByRole('button', { name: /^Details of / }).first().click();
  await details.getByText('When', { exact: true }).waitFor();
  await page.screenshot({ path: `${SHOTS}audit-details-phone.png` });
  await details.getByRole('button', { name: 'Close' }).click();
  await details.waitFor({ state: 'detached' });
  await page.setViewportSize({ width: 1360, height: 900 });
  await member.goto(`${BASE}/audit`);
  await member.waitForURL('**/dashboard');
  assert(
    (await member.locator('mat-sidenav a', { hasText: 'Audit log' }).count()) === 0,
    'members have no Audit log link',
  );

  step('activity report: admins see activity per day, people and actions');
  await page.getByRole('link', { name: 'Activity report' }).click();
  await page.getByRole('heading', { name: 'Actions per day' }).waitFor();
  await page.locator('table[aria-label="Most active people"]').getByText('Max Member').waitFor();
  await page.locator('table[aria-label="Actions by type"]').getByText('Record force released').waitFor();
  await page.screenshot({ path: `${SHOTS}activity-report.png`, fullPage: true });
  const today = new Date().toISOString().slice(0, 10);
  const todayLabel = await page.evaluate(
    (day) =>
      new Intl.DateTimeFormat(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).format(
        new Date(`${day}T00:00:00Z`),
      ),
    today,
  );
  const days = page.getByRole('list', { name: 'Actions per day' }).getByRole('listitem');
  assert((await days.count()) === 30, `the default range lists 30 days (got ${await days.count()})`);
  assert((await days.last().getAttribute('aria-label')).startsWith(`${todayLabel}: `), 'the last bar is today');
  assert(/: no activity$/.test(await days.first().getAttribute('aria-label')), 'a day without actions says so');
  await page.getByText(/activity on \d+ of 30 days/).waitFor();
  const refusedRange = page.getByRole('alert').getByText('"From" must not be after "To".');
  await page.getByRole('button', { name: /^Period: / }).click();
  const periodPanel = page.getByRole('dialog', { name: 'Period dates' });
  assert((await periodPanel.getByRole('option', { name: 'Any time' }).count()) === 0, 'the report offers no "Any time"');
  await periodPanel.getByRole('option', { name: 'Custom…' }).click();
  await periodPanel.getByLabel('From', { exact: true }).fill('2026-09-20');
  await periodPanel.getByLabel('To', { exact: true }).fill('2026-09-10');
  await periodPanel.getByRole('button', { name: 'Done' }).click();
  await periodPanel.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Period: 20 Sep – 10 Sep 2026' }).waitFor();
  await page.getByRole('button', { name: 'Update' }).click();
  await refusedRange.waitFor();
  assert(await page.getByRole('heading', { name: 'Most active people' }).isVisible(), 'the last report stays under a refused range');
  await page.reload();
  await page.getByRole('heading', { name: 'Actions per day' }).waitFor();
  await page.getByRole('radio', { name: 'Table' }).click();
  await page.locator('table[aria-label="Actions per day"]').waitFor();
  await page.getByRole('radio', { name: 'Chart' }).click();
  await page.getByRole('list', { name: 'Actions per day' }).waitFor();
  assert((await page.getByRole('radio', { name: 'Chart' }).getAttribute('aria-checked')) === 'true', 'Chart is selected again');

  step('at phone width the activity report tables stack into cards');
  await phoneWidth(page);
  const peopleCell = page.getByRole('table', { name: 'Most active people' }).getByRole('cell', { name: 'Max Member', exact: true });
  await peopleCell.waitFor();
  assert(
    (await peopleCell.evaluate((td) => getComputedStyle(td).display)) !== 'table-cell',
    'a person is a card, not a table row, at 390px',
  );
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'the activity report does not scroll sideways at 390px');
  await page.screenshot({ path: `${SHOTS}activity-report-phone.png`, fullPage: true });
  await page.setViewportSize({ width: 1360, height: 900 });
  await member.goto(`${BASE}/reports/activity`);
  await member.waitForURL('**/dashboard');

  step('bulk tag and move from the repository');
  await page.goto(`${BASE}/repository`);
  await subfolder(page, 'Finance').click();
  await subfolder(page, 'Invoices').click();
  await page.getByRole('cell', { name: 'Invoice ACME-001', exact: false }).first().waitFor();
  await page.getByLabel('Select all records').check();
  await page.getByRole('button', { name: 'Add tag…' }).click();
  await prompt(page, 'Tag', 'q3-audit', 'Add');
  await page.getByText('Tagged with "q3-audit" (1)').waitFor();

  step('multi-select, link and user fields: define, fill in, display');
  await page.goto(`${BASE}/content-types/new`);
  await page.getByLabel('Name', { exact: true }).fill('Matter');
  await page.getByLabel('Label').fill('Teams');
  await page.getByLabel('Label').blur();
  await selectOption(page, 'Type', 'Multi-select');
  await page.getByLabel('Options (comma separated)').fill('Legal, Finance, HR');
  await page.getByRole('button', { name: 'Add Link field' }).click();
  await page.locator('#field-label:focus').waitFor();
  await page.getByLabel('Label').fill('Portal');
  await page.getByLabel('Label').blur();
  await page.getByRole('button', { name: 'Add Person field' }).click();
  await page.locator('#field-label:focus').waitFor();
  await page.getByLabel('Label').fill('Owner');
  await page.getByLabel('Label').blur();
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForURL(/\/content-types\/[0-9a-f]{24}$/);
  await page.goto(`${BASE}/repository`);
  await page.getByRole('link', { name: 'New record' }).click();
  await page.waitForURL(/\/records\/new/);
  await page.getByRole('heading', { name: 'Invoice metadata' }).waitFor();
  await selectOption(page, 'Content type', 'Matter');
  await page.getByRole('heading', { name: 'Matter metadata' }).waitFor();
  await page.getByLabel('Name', { exact: true }).fill('Merger file');
  await page.locator('mat-form-field:has(mat-select)').filter({ hasText: 'Teams' }).last().click();
  await page.getByRole('option', { name: 'Legal', exact: true }).click();
  await page.getByRole('option', { name: 'HR', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.locator('.cdk-overlay-backdrop').waitFor({ state: 'detached' }).catch(() => undefined);
  await page.getByLabel('Portal').fill('https://deals.example.com/merger');
  await selectOption(page, 'Owner', 'Max Member');
  await page.getByRole('button', { name: 'Create record' }).click();
  await page.waitForURL(/\/records\/[0-9a-f]{24}$/);
  await page.getByText('Legal, HR').waitFor();
  await page.getByText('Max Member', { exact: true }).waitFor();
  assert(
    (await page.getByRole('link', { name: 'https://deals.example.com/merger' }).getAttribute('href')) ===
      'https://deals.example.com/merger',
    'link fields render as links',
  );
  await page.screenshot({ path: `${SHOTS}field-types.png`, fullPage: true });

  step('batch upload: several files become records with shared metadata');
  await page.goto(`${BASE}/repository`);
  await subfolder(page, 'Finance').click();
  await subfolder(page, 'Invoices').click();
  await page.getByRole('heading', { level: 1, name: 'Invoices', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Upload files' }).click();
  const batch = page.locator('mat-dialog-container');
  await batch.getByRole('heading', { name: 'Upload files to Repository / Finance / Invoices', exact: true }).waitFor();
  await batch.getByRole('button', { name: 'Choose files' }).waitFor();
  await batch.getByText('Drag files here, or').waitFor();
  await batch.getByText('Supplier').waitFor();
  await batch.getByLabel('Supplier').fill('Batch Co');
  await batch.locator('input[type=file]').setInputFiles([
    { name: 'scan-001.txt', mimeType: 'text/plain', buffer: Buffer.from('first scan') },
    { name: 'scan-002.txt', mimeType: 'text/plain', buffer: Buffer.from('second scan') },
  ]);
  await batch.getByRole('button', { name: 'Upload 2 files' }).click();
  await batch.getByText('2 of 2 uploaded.').waitFor();
  await page.screenshot({ path: `${SHOTS}batch-upload.png`, fullPage: true });
  await batch.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('link', { name: 'scan-001' }).waitFor();
  await page.getByRole('link', { name: 'scan-002' }).waitFor();

  step('relate records: part of on one side, has part on the other, then remove');
  await page.getByRole('link', { name: 'scan-001' }).click();
  await page.waitForURL(/\/records\/[0-9a-f]{24}$/);
  const related = page.locator('app-relations-panel');
  await related.getByText('No related records yet.').waitFor();
  await related.getByRole('button', { name: 'Add relation' }).click();
  const relate = page.locator('mat-dialog-container');
  await selectOption(page, 'Relation', 'Part of');
  await relate.getByLabel('Find a record').fill('acme-001');
  await relate.getByRole('option', { name: /Invoice ACME-001/ }).click();
  await relate.getByText('Selected: Invoice ACME-001').waitFor();
  await relate.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText('Relation to "Invoice ACME-001" added').waitFor();
  await related.getByText('Related records (1)').waitFor();
  await related.getByRole('heading', { name: 'Part of' }).waitFor();
  await related.getByRole('list', { name: 'Part of' }).getByRole('link', { name: 'Invoice ACME-001' }).click();
  await page.getByRole('heading', { name: 'Invoice ACME-001', level: 1 }).waitFor();
  await related.getByRole('heading', { name: 'Has part' }).waitFor();
  await related.getByRole('list', { name: 'Has part' }).getByRole('link', { name: 'scan-001' }).waitFor();
  await page.screenshot({ path: `${SHOTS}related-records.png`, fullPage: true });
  await related.getByRole('button', { name: 'Remove relation to scan-001' }).click();
  await page.getByText('Relation removed').waitFor();
  await related.getByText('No related records yet.').waitFor();
  assert((await related.getByRole('link', { name: 'scan-001' }).count()) === 0, 'removed relation is gone');

  step('sort a folder by name from the header; the sort is kept in the URL and across folders');
  await page.goto(`${BASE}/repository`);
  await subfolder(page, 'Finance').click();
  await subfolder(page, 'Invoices').click();
  await page.getByRole('heading', { level: 1, name: 'Invoices', exact: true }).waitFor();
  const folderTable = page.getByRole('table', { name: 'Records in this folder' });
  const nameHeader = folderTable.getByRole('columnheader', { name: 'Name' });
  assert((await nameHeader.getAttribute('aria-sort')) === 'ascending', 'a folder lists names A to Z by default');
  await nameHeader.click();
  await page.waitForURL(/[?&]sort=name&order=desc(&|$)/);
  await folderTable.locator('tr.mat-mdc-row').first().filter({ hasText: 'scan-002' }).waitFor();
  const descending = await folderTable
    .locator('td.mat-column-name a')
    .evaluateAll((links) => links.map((a) => [...a.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()));
  assert(
    JSON.stringify(descending) === JSON.stringify(['scan-002', 'scan-001', 'Invoice ACME-001']),
    `name descending lists scan-002, scan-001, Invoice ACME-001 (got ${descending})`,
  );
  assert((await nameHeader.getAttribute('aria-sort')) === 'descending', 'the header shows the descending sort');
  await page.getByRole('navigation', { name: 'Folder path' }).getByRole('link', { name: 'Finance' }).click();
  await page.getByRole('heading', { level: 1, name: 'Finance', exact: true }).waitFor();
  assert(/[?&]sort=name&order=desc(&|$)/.test(page.url()), 'the breadcrumb keeps the sort');

  step('sort search results by name, bulk-select two of them and add a tag');
  await page.goto(`${BASE}/search?q=scan`);
  await page.getByText('2 records', { exact: true }).waitFor();
  const results = page.getByRole('table', { name: 'Search results' });
  await results.getByRole('columnheader', { name: 'Name' }).click();
  await page.waitForURL(/[?&]sort=name&order=asc(&|$)/);
  assert(new URL(page.url()).searchParams.get('q') === 'scan', 'sorting keeps the search text in the URL');
  await results.locator('tr.mat-mdc-row').first().filter({ hasText: 'scan-001' }).waitFor();
  await page.getByLabel('Select scan-001').check();
  await page.getByLabel('Select scan-002').check();
  await page.getByRole('toolbar', { name: 'Bulk actions' }).getByText('2 selected').waitFor();
  await page.getByRole('button', { name: 'Add tag…' }).click();
  await prompt(page, 'Tag', 'batch-review', 'Add');
  await page.getByText('Tagged with "batch-review" (2)').waitFor();
  await results.locator('tr.mat-mdc-row', { hasText: 'scan-002' }).getByText('batch-review').waitFor();
  await page.getByRole('button', { name: /^More filters/ }).click();
  await page.getByRole('button', { name: 'batch-review · 2' }).waitFor();
  assert((await page.getByRole('toolbar', { name: 'Bulk actions' }).count()) === 0, 'the selection clears after the action');
  await page.screenshot({ path: `${SHOTS}search-bulk.png`, fullPage: true });

  step('an Arabic search ignores letter forms and highlights the original');
  const arabicName = 'فاتورة مؤسسة أحمد للتجارة';
  await page.goto(`${BASE}/repository`);
  await page.getByRole('link', { name: 'New record' }).click();
  await page.waitForURL(/\/records\/new/);
  await page.getByRole('heading', { name: 'Invoice metadata' }).waitFor();
  await page.getByLabel('Name', { exact: true }).fill(arabicName);
  await page.getByLabel('Supplier').fill('مؤسسة أحمد');
  await page.getByRole('button', { name: 'Create record' }).click();
  await page.waitForURL(/\/records\/[0-9a-f]{24}$/);
  await page.getByRole('heading', { level: 1, name: arabicName }).waitFor();
  await page.goto(`${BASE}/search?q=${encodeURIComponent('احمد')}`);
  await page.getByText('1 record', { exact: true }).waitFor();
  const arabicResults = page.getByRole('table', { name: 'Search results' });
  const arabicLink = arabicResults.getByRole('link', { name: arabicName });
  await arabicLink.waitFor();
  const arabicMark = arabicLink.locator('mark');
  await arabicMark.first().waitFor();
  const marked = await arabicMark.allTextContents();
  assert(
    JSON.stringify(marked) === JSON.stringify(['أحمد']),
    `the match is marked in the name as stored, with its hamza (got ${JSON.stringify(marked)})`,
  );
  assert((await arabicLink.getAttribute('dir')) === 'auto', 'the name takes its direction from its text');
  await page.screenshot({ path: `${SHOTS}search-arabic.png`, fullPage: true });

  step('record Activity card lists the record activity, newest first');
  await page.goto(`${BASE}/search?q=acme`);
  await page.getByRole('link', { name: 'Invoice ACME-001' }).click();
  await page.waitForURL(/\/records\/[0-9a-f]{24}$/);
  const activityCard = page.locator('app-activity-panel');
  const activityList = activityCard.getByRole('list', { name: 'Record activity' });
  await activityList.getByText('Record force released').waitFor();
  await activityList.getByText('Version restored').waitFor();
  await activityList.getByText('Record checked out').first().waitFor();
  await activityList.getByText('Max Member').first().waitFor();
  await activityCard.getByText('relations added from the other record are not listed').waitFor();
  const activityActions = (await activityList.locator('li strong').allTextContents()).map((t) => t.trim());
  assert(activityActions.every((a) => !a.startsWith('Folder') && a !== 'Access denied'), `only the record’s own entries (got ${activityActions})`);
  assert(activityActions[0] === 'Relation removed', `newest first (got ${activityActions[0]})`);
  assert(!activityActions.includes('Relation added'), 'a relation added from the other record is not listed');
  assert(activityActions.includes('Record tags changed'), 'the bulk tag is listed');
  assert(activityActions.at(-1) === 'Record created', `oldest last (got ${activityActions.at(-1)})`);
  await page.screenshot({ path: `${SHOTS}record-activity.png`, fullPage: true });

  step('a failed sign-in does not stop the member from signing in afterwards');
  const probeContext = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const probe = await probeContext.newPage();
  watchPage(probe, 'probe');
  await probe.goto(`${BASE}/sign-in`);
  await probe.getByLabel('Email').fill(memberEmail);
  await probe.getByLabel('Password').fill('not-the-password');
  await probe.getByRole('button', { name: 'Sign in' }).click();
  await probe.getByRole('alert').getByText('Invalid email or password').waitFor();
  await signIn(probe, memberEmail, 'MemberPassw0rd!');

  step('the audit log is admin-only: a member who just signed in is sent to the dashboard');
  await probe.goto(`${BASE}/audit`);
  await probe.waitForURL('**/dashboard');

  step('members cannot open the admin pages');
  assert((await probe.getByRole('navigation', { name: 'Administration' }).count()) === 0, 'no Administration group for members');
  await probe.goto(`${BASE}/admin`);
  await probe.waitForURL('**/dashboard');
  await probe.goto(`${BASE}/admin/security`);
  await probe.waitForURL('**/dashboard');
  await probeContext.close();

  step('admin Overview shows the same counts as the dashboard');
  await page.goto(`${BASE}/dashboard`);
  const tileNumber = async (label) => {
    const main = page.getByRole('main');
    const tile = main
      .getByRole('link')
      .or(main.getByRole('group'))
      .filter({ has: page.getByText(label, { exact: true }) })
      .first();
    await tile.waitFor();
    return Number((await tile.getByText(/^\d+$/).first().textContent()).trim());
  };
  const dashboardCounts = {
    records: await tileNumber('Records'),
    folders: await tileNumber('Folders'),
    contentTypes: await tileNumber('Content types'),
    members: await tileNumber('Members'),
    trashed: await tileNumber('In trash'),
  };
  const adminNav = page.getByRole('navigation', { name: 'Administration' });
  for (const name of ['Overview', 'Members', 'Security events', 'Activity report']) {
    await adminNav.getByRole('link', { name }).waitFor();
  }
  await adminNav.getByRole('link', { name: 'Overview' }).click();
  await page.waitForURL(/\/admin$/);
  await page.getByRole('heading', { level: 1, name: 'Administration' }).waitFor();
  const overviewCounts = {
    records: await tileNumber('Records'),
    folders: await tileNumber('Folders'),
    contentTypes: await tileNumber('Content types'),
    members: await tileNumber('Active members'),
    trashed: await tileNumber('Records in trash'),
  };
  assert(
    JSON.stringify(overviewCounts) === JSON.stringify(dashboardCounts),
    `overview counts match the dashboard (dashboard ${JSON.stringify(dashboardCounts)}, overview ${JSON.stringify(overviewCounts)})`,
  );
  assert((await tileNumber('Created in the last 7 days')) === dashboardCounts.records, 'records created in the last 7 days = live records');
  assert((await tileNumber('Admins')) === 1, 'one admin');
  assert((await tileNumber('Pending invitations')) === 0, 'no pending invitation');
  assert((await tileNumber('Failed sign-ins')) >= 1, 'the failed sign-in is counted');
  await page.getByRole('list', { name: 'Recent security events' }).getByText('Wrong email or password').first().waitFor();
  await page.screenshot({ path: `${SHOTS}admin-overview.png`, fullPage: true });

  step('Security events lists the failed sign-in, with its reason for admins');
  await page.getByRole('link', { name: 'All security events' }).click();
  await page.waitForURL(/\/admin\/security$/);
  const securityTable = page.getByRole('table', { name: 'Security events' });
  const failedRow = securityTable.locator('tr.mat-mdc-row', { hasText: memberEmail }).filter({ hasText: 'Sign in failed' }).first();
  await failedRow.waitFor();
  const eventChips = (await securityTable.locator('tr.mat-mdc-row .chip').allTextContents()).map((t) => t.trim());
  assert(eventChips.every((c) => SECURITY_EVENT_LABELS.includes(c)), `only security events (got ${eventChips})`);
  await failedRow.getByRole('button', { name: 'Details of Sign in failed' }).click();
  const securityDetails = page.locator('mat-dialog-container');
  await securityDetails.getByText('reason', { exact: true }).waitFor();
  await securityDetails.getByText('credentials', { exact: true }).waitFor();
  await failedRow.getByText('Wrong email or password').waitFor();
  await securityDetails.getByRole('button', { name: 'Close' }).click();
  await securityDetails.waitFor({ state: 'detached' });
  await selectOption(page, 'Event', 'Access denied');
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await page.getByText('No security events match these filters.').or(securityTable.getByText('Access denied').first()).waitFor();
  assert((await securityTable.getByText('Sign in failed').count()) === 0, 'the event filter narrows the list');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Reset' }).click();
  await failedRow.waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'Security events does not scroll sideways at 390px');
  await page.screenshot({ path: `${SHOTS}security-events-phone.png`, fullPage: true });
  await page.getByRole('link', { name: 'Back to Overview' }).click();
  await page.waitForURL(/\/admin$/);
  await page.goto(`${BASE}/admin`);
  await page.getByRole('heading', { level: 1, name: 'Administration' }).waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'the Overview does not scroll sideways at 390px');
  await page.setViewportSize({ width: 1360, height: 900 });

  step('Account lists your sessions, marks this device, and signs out another session');
  const otherContext = await browser.newContext({
    viewport: { width: 1360, height: 900 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0',
  });
  const other = await otherContext.newPage();
  watchPage(other, 'admin, second session');
  await signIn(other, admin.email, admin.password);
  await page.goto(`${BASE}/account`);
  const ownSessions = page.getByRole('list', { name: 'Your sessions' });
  const thisDevice = ownSessions.getByRole('listitem').filter({ hasText: 'This device' });
  await thisDevice.waitFor();
  assert((await thisDevice.count()) === 1, 'exactly one session is this device');
  assert((await thisDevice.getByRole('button').count()) === 0, 'this device has no sign-out button');
  await page.getByText(/signed out within \d+ minutes?/).first().waitFor();
  const firefox = ownSessions.getByRole('listitem').filter({ hasText: 'Firefox on Windows' });
  await firefox.waitFor();
  await firefox.getByRole('button', { name: /^Sign out Firefox on Windows, started / }).click();
  await page.getByText(/Firefox on Windows is signed out\. A tab open there stops working within \d+ minutes?\./).waitFor();
  await firefox.waitFor({ state: 'detached' });
  await other.reload();
  await other.waitForURL('**/sign-in**');
  await otherContext.close();
  const othersLeft = await ownSessions.getByRole('listitem').count();
  if (othersLeft > 1) {
    await page.getByRole('button', { name: 'Sign out other sessions' }).click();
    const confirmOthers = page.getByRole('dialog', { name: 'Sign out other sessions' });
    await confirmOthers.getByText(/They are signed out within \d+ minutes?\./).waitFor();
    await confirmOthers.getByRole('button', { name: 'Sign out others' }).click();
    await page.getByText(/\d+ sessions? signed out\./).waitFor();
  }
  await page.waitForFunction(
    () => document.querySelectorAll('ul[aria-label="Your sessions"] > li').length === 1,
  );
  assert((await page.getByRole('button', { name: 'Sign out other sessions' }).count()) === 0, 'no other sessions left');
  await phoneWidth(page);
  await thisDevice.scrollIntoViewIfNeeded();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'the Account page does not scroll sideways at 390px');
  await page.screenshot({ path: `${SHOTS}account-sessions-phone.png`, fullPage: true });
  await page.setViewportSize({ width: 1360, height: 900 });

  step('an admin sees a member\'s sessions, status and last sign-in');
  await page.goto(`${BASE}/members`);
  const membersTable = page.getByRole('table', { name: 'Members' });
  const maxRow = membersTable.getByRole('row').filter({ hasText: memberEmail });
  await maxRow.getByText('Active', { exact: true }).waitFor();
  assert(/\b(just now|\d+ min ago)\b/.test(await maxRow.textContent()), 'the member\'s last sign-in is shown');
  const rowMenu = page.getByRole('button', { name: 'Actions for Max Member' });
  await rowMenu.click();
  await page.getByRole('menuitem', { name: 'Sessions' }).click();
  const sessionsDialog = page.getByRole('dialog', { name: 'Sessions of Max Member' });
  await sessionsDialog.getByRole('list', { name: 'Sessions of Max Member' }).getByRole('listitem').first().waitFor();
  await sessionsDialog.getByText('Signing out everywhere takes effect immediately.', { exact: false }).waitFor();
  assert((await sessionsDialog.getByText('This device').count()) === 0, 'no "This device" in someone else\'s sessions');
  await sessionsDialog.getByRole('button', { name: 'Close' }).click();
  await sessionsDialog.waitFor({ state: 'detached' });

  step('admin suspends the member; the member\'s next request signs them out');
  await rowMenu.click();
  await page.getByRole('menuitem', { name: 'Suspend' }).click();
  const confirmSuspend = page.getByRole('dialog', { name: 'Suspend member' });
  await confirmSuspend.getByText(/stay checked out; an admin can force-release them/).waitFor();
  await confirmSuspend.getByRole('button', { name: 'Suspend', exact: true }).click();
  await page.getByText('Max Member is suspended and signed out everywhere').waitFor();
  await maxRow.getByText('Suspended', { exact: true }).waitFor();
  assert((await page.getByRole('combobox', { name: 'Role of Max Member' }).count()) === 0, 'no role change for a suspended member');
  await member.getByRole('link', { name: 'Repository', exact: true }).first().click();
  await member.waitForURL('**/sign-in**');
  await member.getByLabel('Email').fill(memberEmail);
  await member.getByLabel('Password').fill('MemberPassw0rd!');
  await member.getByRole('button', { name: 'Sign in' }).click();
  await member.getByRole('alert').getByText('Invalid email or password').waitFor();
  await page.goto(`${BASE}/admin`);
  assert((await tileNumber('Suspended')) === 1, 'the Overview counts the suspended member');

  step('Security events lists the suspension');
  await page.goto(`${BASE}/admin/security`);
  const suspendedRow = page
    .getByRole('table', { name: 'Security events' })
    .getByRole('row')
    .filter({ hasText: 'Member suspended' })
    .filter({ hasText: memberEmail })
    .first();
  await suspendedRow.getByText('As member').waitFor();
  const t3Chips = (await page.getByRole('table', { name: 'Security events' }).locator('tr.mat-mdc-row .chip').allTextContents()).map((t) => t.trim());
  assert(t3Chips.includes('Session revoked'), `the ended session is a security event (got ${t3Chips})`);
  assert(t3Chips.every((c) => SECURITY_EVENT_LABELS.includes(c)), `only security events (got ${t3Chips})`);

  step('admin reactivates the member, who can sign in again');
  await page.goto(`${BASE}/members`);
  await rowMenu.click();
  await page.getByRole('menuitem', { name: 'Reactivate' }).click();
  await page.getByText('Max Member is active again and can sign in').waitFor();
  await maxRow.getByText('Active', { exact: true }).waitFor();
  await signIn(member, memberEmail, 'MemberPassw0rd!');

  step('admin removes the member; Re-invite opens the invitation prefilled, and accepting rejoins');
  await rowMenu.click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await page.getByRole('dialog', { name: 'Remove member' }).getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByText('Member removed', { exact: true }).waitFor();
  await maxRow.getByText('Removed', { exact: true }).waitFor();
  await rowMenu.click();
  assert((await page.getByRole('menuitem', { name: 'Suspend' }).count()) === 0, 'a removed member cannot be suspended');
  await page.getByRole('menuitem', { name: 'Re-invite' }).click();
  const reinvite = page.getByRole('dialog', { name: 'Re-invite Max Member' });
  assert((await reinvite.getByLabel('Email').inputValue()) === memberEmail, 'the re-invite is prefilled with the email');
  assert((await reinvite.getByRole('combobox', { name: 'Role' }).textContent()).includes('Member'), 'the re-invite keeps the role');
  await reinvite.getByRole('button', { name: 'Create invitation' }).click();
  await reinvite.waitFor({ state: 'detached' });
  const resent = new URL((await page.getByRole('status').filter({ hasText: memberEmail }).locator('code').textContent()).trim());
  await member.goto(`${BASE}${resent.pathname}${resent.search}`);
  await member.getByLabel('Your name').fill('Max Member');
  await member.getByLabel('Choose a password').fill('MemberPassw0rd2!');
  await member.getByRole('button', { name: 'Accept and join' }).click();
  await member.waitForURL('**/dashboard');
  await page.reload();
  await maxRow.getByText('Active', { exact: true }).waitFor();
  assert((await membersTable.getByRole('row').filter({ hasText: memberEmail }).count()) === 1, 'rejoining keeps one member row');
  await page.screenshot({ path: `${SHOTS}members.png`, fullPage: true });

  step('role changes reach the signed-in user: a demotion on the next refused request, a self-demotion at once');
  const listRead = (on, path) =>
    on.waitForResponse(
      (response) => new URL(response.url()).pathname === path && response.request().method() === 'GET',
    );
  const setRole = async (on, label, title, { reloads = true } = {}) => {
    await on.getByRole('combobox', { name: 'Role of Max Member' }).click();
    await on.getByRole('option', { name: label, exact: true }).click();
    const ask = on.getByRole('dialog', { name: title });
    const reloaded = reloads
      ? Promise.all([listRead(on, '/api/v1/members'), listRead(on, '/api/v1/invitations')])
      : Promise.resolve();
    await ask.getByRole('button', { name: title, exact: true }).click();
    await ask.waitFor({ state: 'detached' });
    await reloaded;
  };
  const maxAdminNav = member.getByRole('navigation', { name: 'Administration' });
  await setRole(page, 'Admin', 'Make admin');
  await page.getByText('Max Member is now an admin').waitFor();
  await member.goto(`${BASE}/dashboard`);
  await maxAdminNav.waitFor();
  await setRole(page, 'Member', 'Make member');
  await page.getByText('Max Member is now a member').waitFor();
  await maxAdminNav.getByRole('link', { name: 'Overview' }).click();
  await maxAdminNav.waitFor({ state: 'detached' });
  await setRole(page, 'Admin', 'Make admin');
  await page.getByText('Max Member is now an admin').waitFor();
  await member.goto(`${BASE}/members`);
  await setRole(member, 'Member', 'Make member', { reloads: false });
  await member.waitForURL('**/dashboard');
  await member.getByText('Max Member is now a member').waitFor();
  assert((await maxAdminNav.count()) === 0, 'an admin who made themselves a member loses the admin pages at once');

  await memberContext.close();
  await adminContext.close();
}
