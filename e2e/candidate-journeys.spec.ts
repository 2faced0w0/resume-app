import { acceptAndSetPassword, expect, inviteThroughScreen, linkIn, signIn, test, waitForMail } from './support.ts';

test('an invited candidate accepts, sets a password, signs in and signs out', async ({ browser, db, page, world }) => {
  const link = await inviteThroughScreen(browser, db, world);

  await acceptAndSetPassword(page, link, world.candidate.password);
  await signIn(page, world.candidate.email, world.candidate.password);

  await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Candidate sign in' })).toBeVisible();
});

test('a used invitation link cannot be used again', async ({ browser, db, page, world }) => {
  const link = await inviteThroughScreen(browser, db, world);
  await acceptAndSetPassword(page, link, world.candidate.password);

  const second = await browser.newPage();
  await second.goto(link);

  await expect(second.getByRole('alert')).toContainText('This link is no longer valid');
  await second.close();
});

test('a candidate who declines gets no account and the coordinator is told', async ({ browser, db, page, world }) => {
  const link = await inviteThroughScreen(browser, db, world);

  await page.goto(link);
  await page.getByRole('button', { name: 'Decline', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, decline' }).click();

  await expect(page.getByRole('heading', { name: 'You declined' })).toBeVisible();
  expect(await waitForMail(world.coordinator.email, /declined/i)).toContain(world.candidate.name);
  await page.goto('/sign-in');
  await page.goto(link);
  await expect(page.getByRole('alert')).toContainText('This link is no longer valid');
  const user = await db.user.findUniqueOrThrow({ where: { email: world.candidate.email } });
  expect(user.passwordHash).toBeNull();
});

test('an expired invitation link is refused', async ({ browser, db, page, world }) => {
  const link = await inviteThroughScreen(browser, db, world);
  await db.invitation.updateMany({
    where: { user: { email: world.candidate.email } },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });

  await page.goto(link);

  await expect(page.getByRole('alert')).toContainText('This link is no longer valid');
  await expect(page.getByRole('checkbox')).toHaveCount(0);
});

test('a candidate who forgot the password chooses a new one by email', async ({ browser, db, page, world }) => {
  await acceptAndSetPassword(page, await inviteThroughScreen(browser, db, world), world.candidate.password);
  const replacement = `${world.candidate.password} again`;

  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(world.candidate.email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await page.goto(linkIn(await waitForMail(world.candidate.email, /reset/i)));
  await page.getByLabel('New password').fill(replacement);
  await page.getByLabel('Repeat the password').fill(replacement);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('heading', { name: 'Password changed' })).toBeVisible();

  await signIn(page, world.candidate.email, world.candidate.password);
  await expect(page.getByRole('alert')).toContainText('Email or password is not correct');
  await signIn(page, world.candidate.email, replacement);
  await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
});
