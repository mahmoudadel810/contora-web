import { readFileSync } from 'node:fs';
import { request } from 'playwright-core';
import { assert, BASE, prompt, SHOTS, signUp, step } from './support.mjs';

const API = `${BASE}/api/v1`;

async function apiAs(email, password) {
  const client = await request.newContext();
  const res = await client.post(`${API}/auth/sign-in`, { data: { email, password } });
  assert(res.ok(), `API sign-in as ${email} (got ${res.status()})`);
  const session = await res.json();
  return { client, token: session.accessToken, userId: session.user.id };
}

async function grant(admin, userId, folderId, level) {
  const res = await admin.client.put(`${API}/access/grants`, {
    headers: { Authorization: `Bearer ${admin.token}` },
    data: { userId, targetType: 'folder', targetId: folderId, level },
  });
  assert(res.ok(), `grant ${level} on the folder (got ${res.status()})`);
}

async function invite(page, email) {
  await page.goto(`${BASE}/members`);
  await page.getByRole('button', { name: 'Invite someone' }).click();
  const dialog = page.getByRole('dialog', { name: 'Invite someone' });
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByRole('button', { name: 'Create invitation' }).click();
  await dialog.waitFor({ state: 'detached' });
  const box = page.locator('.link-box', { hasText: email });
  const sent = new URL((await box.locator('code').textContent()).trim());
  return `${BASE}${sent.pathname}${sent.search}`;
}

async function join(browser, watchPage, link, name, password) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await context.newPage();
  watchPage(page, name);
  await page.goto(link);
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Choose a password').fill(password);
  await page.getByRole('button', { name: 'Accept and join' }).click();
  await page.waitForURL('**/dashboard');
  return page;
}

async function shareEntry(page) {
  const button = page.getByRole('button', { name: 'Share', exact: true });
  if ((await button.count()) > 0) return button;
  await page.getByRole('button', { name: 'Record actions' }).click();
  return page.getByRole('menuitem', { name: 'Share', exact: true });
}

async function createLink(page, { days = '7 days', password } = {}) {
  await (await shareEntry(page)).click();
  const dialog = page.getByRole('dialog', { name: /^Share / });
  await dialog.getByText('Anyone with the link can open it — no account needed.').first().waitFor();
  await dialog.getByRole('radio', { name: days, exact: true }).check();
  if (password) await dialog.getByLabel('Password (optional)').fill(password);
  await dialog.getByRole('button', { name: 'Create link' }).click();
  await dialog.getByText('it will not be shown again').waitFor();
  const url = await dialog.getByLabel('Share link').inputValue();
  await dialog.getByRole('button', { name: 'Copy' }).click();
  await page.getByText('Link copied').waitFor();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await dialog.waitFor({ state: 'detached' });
  const parsed = new URL(url);
  assert(
    parsed.pathname === '/s' && parsed.search === '',
    `the link keeps its token out of path and query (path ${parsed.pathname === '/s' ? '/s' : 'not /s'}, query ${parsed.search ? 'present' : 'empty'})`,
  );
  assert(/^#[A-Za-z0-9_-]{43}$/.test(parsed.hash), 'the token is the fragment');
  return `${BASE}/s${parsed.hash}`;
}

async function stranger(browser, watchPage, label) {
  const context = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 1360, height: 900 },
  });
  const page = await context.newPage();
  watchPage(page, label);
  return page;
}

async function downloadFrom(page, expected, fileName, name) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const download = await pending;
  const saved = `${SHOTS}${name}`;
  await download.saveAs(saved);
  assert(
    download.suggestedFilename() === fileName,
    `the download keeps the file name (got ${download.suggestedFilename()})`,
  );
  assert(readFileSync(saved, 'utf8') === expected, 'the shared download has the file content');
}

export async function shareFlow(browser, failures, watchPage) {
  const stamp = Date.now();
  const adminEmail = `e2e-share-admin-${stamp}@example.test`;
  const editorEmail = `e2e-share-editor-${stamp}@example.test`;
  const viewerEmail = `e2e-share-viewer-${stamp}@example.test`;
  const password = 'E2ePassw0rd!';
  const linkPassword = 'Open-Sesame-42';
  const content = `Shared memo ${stamp}`;
  const fileName = `memo-${stamp}.txt`;

  const adminContext = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const admin = await adminContext.newPage();
  watchPage(admin, 'share-admin');

  step('share: a throwaway workspace with a record that has a file');
  await signUp(admin, {
    tenant: `E2E Share ${stamp}`,
    name: 'Sally Admin',
    email: adminEmail,
    password,
  });
  await admin.goto(`${BASE}/content-types/new`);
  await admin.getByLabel('Name', { exact: true }).fill('Memo');
  await admin.getByLabel('Label').nth(0).fill('Subject');
  await admin.getByLabel('Label').nth(0).blur();
  await admin.getByRole('button', { name: 'Create' }).click();
  await admin.waitForURL(/\/content-types\/[0-9a-f]{24}$/);
  await admin.goto(`${BASE}/repository`);
  await admin.getByRole('button', { name: 'New folder' }).click();
  await prompt(admin, 'Folder name', 'Outbox', 'Create');
  await admin
    .getByRole('region', { name: 'Subfolders' })
    .getByRole('link', { name: 'Outbox', exact: true })
    .click();
  await admin.getByRole('heading', { level: 1, name: 'Outbox', exact: true }).waitFor();
  const folderId = new URL(admin.url()).pathname.split('/').pop();
  await admin.getByRole('link', { name: 'New record' }).click();
  await admin.waitForURL(/\/records\/new\?folderId=/);
  await admin.getByLabel('Name', { exact: true }).fill('Quarterly memo');
  await admin.getByLabel('Subject').fill('Q3');
  await admin
    .locator('input[type=file]')
    .setInputFiles({ name: fileName, mimeType: 'text/plain', buffer: Buffer.from(content) });
  await admin.getByRole('button', { name: 'Create record' }).click();
  await admin.waitForURL(/\/records\/[0-9a-f]{24}$/);
  const recordUrl = admin.url();

  step('share: an Edit member and a View member join');
  const editor = await join(
    browser,
    watchPage,
    await invite(admin, editorEmail),
    'Eddie Editor',
    password,
  );
  const viewer = await join(
    browser,
    watchPage,
    await invite(admin, viewerEmail),
    'Vera Viewer',
    password,
  );
  const adminApi = await apiAs(adminEmail, password);
  const editorApi = await apiAs(editorEmail, password);
  const viewerApi = await apiAs(viewerEmail, password);
  await grant(adminApi, editorApi.userId, folderId, 'edit');
  await grant(adminApi, viewerApi.userId, folderId, 'view');
  await Promise.all([
    adminApi.client.dispose(),
    editorApi.client.dispose(),
    viewerApi.client.dispose(),
  ]);

  step('share: an Edit member creates a 7-day link, sees it once, and copies it');
  await editor.goto(recordUrl);
  await editor.getByRole('heading', { level: 1, name: 'Quarterly memo' }).waitFor();
  const openLink = await createLink(editor);
  await editor.getByRole('heading', { name: 'Share links (1)' }).waitFor();
  const panel = editor.getByRole('list', { name: 'Share links' });
  await panel.getByText('Active', { exact: true }).waitFor();
  await panel.getByText('Password: no').waitFor();
  assert(
    !(await editor.content()).includes(new URL(openLink).hash.slice(1)),
    'after Done the page no longer holds the token',
  );

  step('share: someone with no account opens the link and downloads the file');
  const outsider = await stranger(browser, watchPage, 'share-outsider');
  await outsider.goto(openLink);
  await outsider.getByRole('heading', { level: 1, name: fileName }).waitFor();
  await outsider.getByText('Shared by Eddie Editor').waitFor();
  assert(
    new URL(outsider.url()).pathname === '/s',
    `the public page does not redirect to sign-in (at ${new URL(outsider.url()).pathname})`,
  );
  assert(
    (await outsider.locator('meta[name="robots"]').getAttribute('content')) === 'noindex',
    'the public page asks search engines not to index it',
  );
  assert(
    (await outsider.getByRole('button', { name: /theme/i }).count()) === 0,
    'no theme toggle on the public page',
  );
  await downloadFrom(outsider, content, fileName, 'shared-open.txt');

  step('share: the public page fits a 390 px phone without sideways scroll');
  await outsider.setViewportSize({ width: 390, height: 844 });
  await outsider.getByRole('button', { name: 'Download' }).waitFor();
  assert(
    await outsider.evaluate(() => document.documentElement.scrollWidth <= 390),
    'the public share page does not scroll sideways at 390px',
  );
  await outsider.screenshot({ path: `${SHOTS}share-public-phone.png`, fullPage: true });

  step('share: a password link refuses a wrong password and opens with the right one');
  await editor.goto(recordUrl);
  const protectedLink = await createLink(editor, { days: '1 day', password: linkPassword });
  await editor.getByRole('heading', { name: 'Share links (2)' }).waitFor();
  await editor.getByRole('list', { name: 'Share links' }).getByText('Password: yes').waitFor();
  const recipient = await stranger(browser, watchPage, 'share-recipient');
  await recipient.goto(protectedLink);
  await recipient.getByRole('heading', { level: 1, name: 'This file is protected' }).waitFor();
  assert(
    (await recipient.getByText(fileName).count()) === 0,
    'nothing about the file shows before the password',
  );
  await recipient.getByLabel('Password', { exact: true }).fill('not-the-password');
  await recipient.getByRole('button', { name: 'Open' }).click();
  await recipient.getByRole('alert').waitFor();
  await recipient.getByRole('heading', { level: 1, name: 'This file is protected' }).waitFor();
  await recipient.getByLabel('Password', { exact: true }).fill(linkPassword);
  await recipient.getByRole('button', { name: 'Open' }).click();
  await recipient.getByRole('heading', { level: 1, name: fileName }).waitFor();
  await downloadFrom(recipient, content, fileName, 'shared-protected.txt');

  step('share: revoking a link makes it answer not found on the next open');
  await editor.goto(recordUrl);
  await editor.getByRole('heading', { name: 'Share links (2)' }).waitFor();
  await editor
    .getByRole('list', { name: 'Share links' })
    .getByRole('button', { name: /^Revoke link/ })
    .nth(1)
    .click();
  const confirm = editor.locator('mat-dialog-container');
  await confirm.getByText('Revoke this link?').waitFor();
  await confirm.getByRole('button', { name: 'Revoke' }).click();
  await editor.getByText('Link revoked').waitFor();
  await editor
    .getByRole('list', { name: 'Share links' })
    .getByText('Revoked by Eddie Editor')
    .waitFor();
  await outsider.reload();
  await outsider.getByRole('heading', { level: 1, name: 'Share link not found' }).waitFor();

  step('share: a View-only member is not offered Share');
  await viewer.goto(recordUrl);
  await viewer.getByRole('heading', { level: 1, name: 'Quarterly memo' }).waitFor();
  assert(
    (await viewer.getByRole('button', { name: 'Share', exact: true }).count()) === 0,
    'no Share button for View access',
  );
  const actions = viewer.getByRole('button', { name: 'Record actions' });
  if ((await actions.count()) > 0) {
    await actions.click();
    assert(
      (await viewer.getByRole('menuitem', { name: 'Share', exact: true }).count()) === 0,
      'no Share menu item for View access',
    );
    await viewer.keyboard.press('Escape');
  }

  step('share: the admin lists every link and revokes a member’s');
  await admin.goto(`${BASE}/admin/share-links`);
  await admin.getByRole('heading', { level: 1, name: 'Share links' }).waitFor();
  const table = admin.getByRole('table', { name: 'Share links' });
  await table.getByRole('cell', { name: 'Quarterly memo' }).first().waitFor();
  assert(
    (await table.getByRole('row').count()) === 2,
    'the Active filter shows the one live link (plus the header row)',
  );
  await table
    .getByRole('button', { name: 'Revoke link to Quarterly memo shared by Eddie Editor' })
    .click();
  await admin.locator('mat-dialog-container').getByRole('button', { name: 'Revoke' }).click();
  await admin.getByText('Link revoked').waitFor();
  await admin.getByRole('heading', { name: 'No active share links' }).waitFor();
  await admin
    .getByRole('radio', { name: 'All' })
    .or(admin.getByRole('button', { name: 'All', exact: true }))
    .click();
  await table.getByText('Revoked by Sally Admin').waitFor();
  await recipient.reload();
  await recipient.getByRole('heading', { level: 1, name: 'Share link not found' }).waitFor();

  step('share: the admin page fits a 390 px phone without sideways scroll');
  await admin.setViewportSize({ width: 390, height: 844 });
  await table.getByRole('cell', { name: 'Quarterly memo' }).first().waitFor();
  assert(
    await admin.evaluate(() => document.documentElement.scrollWidth <= 390),
    'the share links page does not scroll sideways at 390px',
  );
  await admin.setViewportSize({ width: 1360, height: 900 });

  await Promise.all([
    outsider.context().close(),
    recipient.context().close(),
    editor.context().close(),
    viewer.context().close(),
  ]);
  return { adminEmail, password };
}
