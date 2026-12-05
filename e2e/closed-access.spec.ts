import { expect, signIn, staffPage, test } from './support.ts';

for (const path of ['/sign-up', '/register', '/create-account']) {
  test(`there is no registration page at ${path}`, async ({ page }) => {
    await page.goto(path);

    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(page.locator('input')).toHaveCount(0);
  });
}

test('the sign-in screen offers no way to create an account', async ({ page }) => {
  await page.goto('/sign-in');

  await expect(page.getByText('Accounts are created by invitation only.')).toBeVisible();
  await expect(page.getByRole('link', { name: /sign up|register|create/i })).toHaveCount(0);
});

test('a visitor cannot reach staff screens', async ({ page }) => {
  await page.goto('/staff/admin/people');

  await expect(page.getByRole('heading', { name: 'Staff sign in' })).toBeVisible();
});

test('a person nobody invited cannot sign in', async ({ page }) => {
  await signIn(page, 'nobody@mavericks.test', 'a long enough passphrase');

  await expect(page.getByRole('alert')).toContainText('Email or password is not correct');
});

test('a coordinator cannot reach administration', async ({ browser, db, world }) => {
  const page = await staffPage(browser, db, world.coordinator.id);

  await page.goto('/staff/admin/people');

  await expect(page.getByRole('table', { name: 'Staff with access' })).toHaveCount(0);
  const response = await page.request.get('/api/admin/staff');
  expect(response.status()).toBe(403);
  await page.context().close();
});
