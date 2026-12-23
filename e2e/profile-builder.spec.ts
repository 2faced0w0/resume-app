import { readFile } from 'node:fs/promises';
import { acceptAndSetPassword, expect, inviteThroughScreen, signIn, test } from './support.ts';

test('a candidate builds a resume, sees the page meter, submits it and finds it again after reloading', async ({ browser, db, page, world }) => {
  const link = await inviteThroughScreen(browser, db, world);
  await acceptAndSetPassword(page, link, world.candidate.password);
  await signIn(page, world.candidate.email, world.candidate.password);
  await page.getByRole('link', { name: 'Open your resume' }).click();
  await expect(page.getByLabel('Full name')).toBeVisible();
  const submit = page.getByRole('button', { name: 'Submit resume' });
  await expect(submit).toBeDisabled();

  await page.getByLabel('Full name').fill('Asha Rao');
  await page.getByLabel('Job title').fill('Associate Software Engineer');
  await page.getByLabel('Phone').fill('+91 98765 43210');
  await page.getByLabel('Email', { exact: true }).fill('asha@example.com');
  await page.getByRole('textbox', { name: 'Summary' }).fill('Graduate engineer trained in cloud and Java.');
  await page.getByRole('button', { name: 'Add education' }).click();
  await page.getByLabel('Degree').fill('B.Tech Computer Science');
  await page.getByLabel('Institution').fill('Example Institute');
  await page.getByLabel('Year of completion').fill('2026');
  await page.getByLabel('Languages').fill('Java, Python');

  await expect(page.getByText('Everything needed is filled in.')).toBeVisible();
  await expect(page.getByText(/of one page used/)).toBeVisible();
  await submit.click();
  await expect(page.getByText('Submitted as version 1.')).toBeVisible();

  for (const [label, extension, start] of [
    ['Download Word, version 1', 'docx', 'PK'],
    ['Download PDF, version 1', 'pdf', '%PDF'],
  ] as const) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: label }).click()]);
    expect(download.suggestedFilename()).toBe(`Asha-Rao-resume-v1.${extension}`);
    const file = await readFile(await download.path());
    expect(file.subarray(0, start.length).toString('latin1')).toBe(start);
  }

  const shots = process.env.SHOTS_DIR ?? 'test-results/screens';
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: `${shots}/builder-light-1440.png` });
  await page.getByRole('button', { name: 'Dark' }).click();
  await page.screenshot({ path: `${shots}/builder-dark-1440.png` });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.screenshot({ path: `${shots}/builder-dark-375.png`, fullPage: true });

  await page.reload();
  await expect(page.getByLabel('Full name')).toHaveValue('Asha Rao');
  await expect(page.getByText('Version 1,')).toBeVisible();
});
