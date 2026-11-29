import { expect, test } from '@playwright/test';

// Exercises the real React page/dialog with controlled API responses. This is
// not live-provider acceptance and its screenshots must not be labelled as such.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('logout-fixture-initialized')) {
      localStorage.setItem('access_token', 'logout-ui-fixture');
      localStorage.setItem('socialu_session', JSON.stringify({ access_token: 'logout-ui-fixture' }));
      sessionStorage.setItem('logout-fixture-initialized', 'yes');
    }
  });
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/logout') return route.fulfill({ status: 503, json: { error: 'controlled failure' } });
    if (path === '/api/auth/session') return route.fulfill({ json: { authenticated: true, community: { name: 'Test campus' } } });
    if (path === '/api/preferences/appearance') return route.fulfill({ json: { placement: 'side' } });
    return route.fulfill({ json: { notifications: [], invitations: [], requests: [], events: [], entries: [], unreadCount: 0, optOut: false } });
  });
  await page.goto('/profile/settings');
  await expect(page.getByRole('heading', { name: 'Profile settings', exact: true })).toBeVisible();
});

test('opening, Cancel and Escape preserve credentials and never request logout', async ({ page }) => {
  const logoutRequests: string[] = [];
  page.on('request', request => { if (new URL(request.url()).pathname === '/api/auth/logout') logoutRequests.push(request.url()); });
  const before = await page.evaluate(() => ({ token: localStorage.getItem('access_token'), session: localStorage.getItem('socialu_session') }));
  const originalUrl = page.url();
  const trigger = page.getByRole('button', { name: 'Log out', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Log out of SocialU?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  expect(logoutRequests).toHaveLength(0);
  expect(page.url()).toBe(originalUrl);
  expect(await page.evaluate(() => ({ token: localStorage.getItem('access_token'), session: localStorage.getItem('socialu_session') }))).toEqual(before);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Profile settings', exact: true })).toBeVisible();
});

test('a failed confirmation keeps credentials, displays feedback and permits cancellation', async ({ page }) => {
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Log out of SocialU?' });
  await dialog.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Unable to end your session. Please try again.');
  expect(await page.evaluate(() => localStorage.getItem('access_token'))).toBe('logout-ui-fixture');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).not.toBeVisible();
});

test('an in-flight confirmed logout cannot be dismissed or submitted twice', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let requests = 0;
  await page.route('**/api/auth/logout', async route => {
    requests++; await gate;
    await route.fulfill({ json: { signedOut: true } });
  });
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Log out of SocialU?' });
  try {
    await dialog.getByRole('button', { name: 'Log out', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Logging out…', exact: true })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
  } finally { release(); }
  await expect(page).toHaveURL(/\/login$/);
  expect(requests).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('access_token'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('socialu_session'))).toBeNull();
});
