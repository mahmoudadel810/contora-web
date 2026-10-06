import { assert, BASE, prompt, selectOption, SHOTS, signUp, step } from './support.mjs';

const EMPTY = 'Nothing has been shared with you yet — ask an admin for access';

export async function accessFlow(browser, failures, watchPage) {
  const stamp = Date.now();
  const adminEmail = `e2e-access-admin-${stamp}@example.test`;
  const memberEmail = `e2e-access-member-${stamp}@example.test`;
  const shared = `Shared ${stamp}`;
  const hidden = `Private ${stamp}`;

  const adminContext = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await adminContext.newPage();
  watchPage(page, 'admin');

  step('an admin creates two folders in a new workspace');
  await signUp(page, { tenant: `E2E Access ${stamp}`, name: 'Ada Admin', email: adminEmail, password: 'E2ePassw0rd!' });
  await page.goto(`${BASE}/repository`);
  for (const name of [shared, hidden]) {
    await page.getByRole('button', { name: 'New folder' }).click();
    await prompt(page, 'Folder name', name, 'Create');
    await page.getByRole('region', { name: 'Subfolders' }).getByRole('link', { name, exact: true }).waitFor();
  }

  step('invite a member, who accepts in a separate browser');
  await page.goto(`${BASE}/members`);
  await page.getByRole('button', { name: 'Invite someone' }).click();
  const invite = page.getByRole('dialog', { name: 'Invite someone' });
  await invite.getByLabel('Email').fill(memberEmail);
  await invite.getByRole('button', { name: 'Create invitation' }).click();
  await invite.waitFor({ state: 'detached' });
  const sent = new URL((await page.locator('.link-box code').textContent()).trim());
  const memberContext = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const member = await memberContext.newPage();
  watchPage(member, 'member');
  await member.goto(`${BASE}${sent.pathname}${sent.search}`);
  await member.getByLabel('Your name').fill('Max Member');
  await member.getByLabel('Choose a password').fill('MemberPassw0rd!');
  await member.getByRole('button', { name: 'Accept and join' }).click();
  await member.waitForURL('**/dashboard');

  step('a member without grants is told to ask an admin, and sees no folder names');
  await member.goto(`${BASE}/repository`);
  await member.getByRole('heading', { name: 'Shared with you' }).waitFor();
  await member.getByText(EMPTY).waitFor();
  for (const name of [shared, hidden]) {
    assert((await member.getByText(name).count()) === 0, `an ungranted member does not see "${name}"`);
  }

  step('the admin gives the member View on one folder');
  await page.goto(`${BASE}/repository`);
  await page.getByRole('region', { name: 'Subfolders' }).getByRole('link', { name: shared, exact: true }).click();
  await page.waitForURL(/\/repository\/[0-9a-f]{24}$/);
  const sharedUrl = page.url();
  await page.getByRole('button', { name: 'Folder actions' }).first().click();
  await page.getByRole('menuitem', { name: 'Manage access' }).click();
  const dialog = page.getByRole('dialog', { name: `Manage access to ${shared}` });
  await dialog.getByText('No one has been given access here directly.').waitFor();
  const giveButton = dialog.getByRole('button', { name: 'Give access' });
  assert(await giveButton.isDisabled(), 'Give access waits for a member');
  await selectOption(page, 'Member', `Max Member (${memberEmail})`);
  await giveButton.click();
  await page.getByText(`Max Member can now view ${shared}`).waitFor();
  const level = dialog.getByRole('combobox', { name: 'Access level for Max Member' });
  await level.waitFor();
  assert((await level.textContent()).includes('View'), 'the new grant shows View');

  step('at phone width the dialog does not scroll sideways');
  await page.setViewportSize({ width: 390, height: 844 });
  await dialog.getByRole('button', { name: 'Remove access for Max Member' }).waitFor();
  assert(
    await dialog.locator('mat-dialog-content').evaluate(
      (el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= 390,
    ),
    'the Manage access dialog fits 390px',
  );
  const remove = await dialog.getByRole('button', { name: 'Remove access for Max Member' }).boundingBox();
  assert(remove && remove.x >= 0 && remove.x + remove.width <= 390, `Remove is on screen at 390px (got ${JSON.stringify(remove)})`);
  await page.screenshot({ path: `${SHOTS}manage-access-phone.png` });
  await page.setViewportSize({ width: 1360, height: 900 });

  step('the member now sees the shared folder with View, and still not the other one');
  await member.goto(`${BASE}/repository`);
  const sharedFolders = member.getByRole('navigation', { name: 'Shared folders' }).or(member.getByRole('list', { name: 'Shared folders' }));
  const entry = sharedFolders.getByRole('link', { name: new RegExp(shared) });
  await entry.waitFor();
  assert((await entry.textContent()).includes('View'), 'the entry shows the View level');
  assert((await member.getByText(hidden).count()) === 0, 'the ungranted folder stays hidden');
  await entry.click();
  await member.waitForURL(sharedUrl);
  await member.getByRole('heading', { name: shared }).waitFor();

  step('the admin raises the level to Edit in place');
  await level.click();
  await page.getByRole('option', { name: 'Edit', exact: true }).click();
  await page.getByText(`Max Member can now edit ${shared}`).waitFor();

  step('the admin removes the grant; the member loses the folder');
  await dialog.getByRole('button', { name: 'Remove access for Max Member' }).click();
  await page.getByText(`Removed Max Member's access to ${shared}`).waitFor();
  await dialog.getByText('No one has been given access here directly.').waitFor();
  assert((await dialog.getByRole('status').count()) === 0, 'no check-out note when nothing was held');
  await page.waitForFunction(() => document.activeElement?.closest('mat-form-field')?.textContent?.includes('Member'));
  await dialog.getByRole('button', { name: 'Close' }).click();
  await dialog.waitFor({ state: 'detached' });
  await member.goto(`${BASE}/repository`);
  await member.getByText(EMPTY).waitFor();
  await member.goto(sharedUrl);
  await member.getByRole('heading', { name: 'Shared with you' }).waitFor();
  assert((await member.getByRole('heading', { name: shared }).count()) === 0, 'a revoked folder is not shown');

  step('the grant and the revoke are security events with the grantee and level');
  await page.goto(`${BASE}/admin/security`);
  const events = page.getByRole('table').first();
  await events.getByText(`${memberEmail} · View`, { exact: true }).first().waitFor();
  await events.getByText(`${memberEmail} · View → Edit`, { exact: true }).first().waitFor();
  await events.getByText(`${memberEmail} · Was Edit`, { exact: true }).first().waitFor();

  if (failures.length > 0) throw new Error(`Browser reported problems:\n${failures.join('\n')}`);
  await adminContext.close();
  await memberContext.close();
}
