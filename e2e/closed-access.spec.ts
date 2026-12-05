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

test('a coordinator can look at another batch but cannot invite into it', async ({ browser, db, world }) => {
  const other = await db.batch.create({ data: { code: `ZZ-${world.batch.code}`, name: 'Another batch' } });
  const page = await staffPage(browser, db, world.coordinator.id);

  await page.goto('/staff');
  await expect(page.getByLabel('Batch', { exact: true })).toHaveValue(world.batch.id);
  await expect(page.getByRole('region', { name: 'Invite one candidate' })).toBeVisible();

  await page.getByLabel('Batch', { exact: true }).selectOption(other.id);
  await expect(page.getByText('No candidates in this batch yet.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Invite one candidate' })).toHaveCount(0);
  const session = await (await page.request.get('/api/me')).json();
  const refused = await page.request.post(`/api/batches/${other.id}/invitations`, {
    headers: { origin: new URL(page.url()).origin, 'x-csrf-token': session.data.csrfToken },
    data: { candidateId: world.candidate.id, name: world.candidate.name, email: world.candidate.email },
  });
  expect(refused.status()).toBe(403);
  expect((await refused.json()).error.code).toBe('forbidden');
  await page.context().close();
});

test('a coordinator cannot reach administration', async ({ browser, db, world }) => {
  const page = await staffPage(browser, db, world.coordinator.id);

  await page.goto('/staff/admin/people');

  await expect(page.getByRole('table', { name: 'Staff with access' })).toHaveCount(0);
  const response = await page.request.get('/api/admin/staff');
  expect(response.status()).toBe(403);
  await page.context().close();
});
