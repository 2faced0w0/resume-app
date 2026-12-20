import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { WEB_ORIGIN } from './environment.ts';
import { expect, inviteThroughScreen, signIn, staffPage, test } from './support.ts';

const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const SHOTS = process.env.SHOTS_DIR ?? 'test-results/screens';
const WIDTHS = [320, 768, 1024, 1440] as const;
const THEMES = ['light', 'dark'] as const;
const MAX_BLURRED_LAYERS = 3;
const MIN_TARGET = 24;

type Theme = (typeof THEMES)[number];

interface AxeViolation {
  id: string;
  nodes: { target: string[] }[];
}

async function axeViolations(page: Page): Promise<string[]> {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const { axe } = window as unknown as { axe: { run: () => Promise<{ violations: AxeViolation[] }> } };
    const result = await axe.run();
    return result.violations.map((v) => `${v.id}: ${v.nodes.map((node) => node.target.join(' ')).join(', ')}`);
  });
}

/** Facts about the drawn page that only a real browser knows. */
const layout = (page: Page) =>
  page.evaluate((minimum) => {
    const visible = (element: Element) => {
      const box = element.getBoundingClientRect();
      return box.width > 1 && box.height > 1 && getComputedStyle(element).visibility !== 'hidden';
    };
    const name = (element: Element) =>
      `${element.tagName.toLowerCase()}.${element.className} "${element.textContent?.trim().slice(0, 30)}"`;
    const frame = document.querySelector('.shell')?.getBoundingClientRect();
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      uncovered: Math.round(document.documentElement.scrollHeight - (frame ? frame.bottom + window.scrollY : 0)),
      blurred: [...document.querySelectorAll('*')].filter(
        (element) => visible(element) && getComputedStyle(element).backdropFilter !== 'none',
      ).length,
      small: [...document.querySelectorAll('button, select, textarea, input, nav a')]
        .filter(visible)
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return box.width < minimum || box.height < minimum;
        })
        .map(name),
    };
  }, MIN_TARGET);

/** Checks one screen in one theme at every width, with axe (colour contrast included) at the ends. */
async function inspect(page: Page, theme: Theme, screen: string): Promise<void> {
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  for (const width of WIDTHS) {
    const at = `${screen} ${theme} ${width}px`;
    await page.setViewportSize({ width, height: 900 });
    const found = await layout(page);
    expect.soft(found.overflow, `${at}: page scrolls sideways`).toBeLessThanOrEqual(0);
    expect.soft(found.uncovered, `${at}: page ground stops short of the end`).toBeLessThanOrEqual(1);
    expect.soft(found.blurred, `${at}: blurred layers`).toBeLessThanOrEqual(MAX_BLURRED_LAYERS);
    expect.soft(found.small, `${at}: targets under ${MIN_TARGET}px`).toEqual([]);
    await page.screenshot({ path: join(SHOTS, `${screen}-${theme}-${width}.png`), fullPage: true });
    if (width === 320 || width === 1440) expect.soft(await axeViolations(page), `${at}: axe`).toEqual([]);
  }
}

const settle = (page: Page, theme: Theme) => page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });

for (const theme of THEMES) {
  test.describe(`${theme} theme`, () => {
    test.setTimeout(180_000);

    test('candidate view', async ({ browser, db, page, world }) => {
      const link = await inviteThroughScreen(browser, db, world);
      const requests: string[] = [];
      page.on('request', (request) => requests.push(request.url()));
      await settle(page, theme);

      await page.goto('/sign-in');
      await inspect(page, theme, 'candidate-sign-in');
      await page.goto('/forgot-password');
      await inspect(page, theme, 'candidate-forgot-password');
      await page.goto(link);
      await expect(page.getByRole('checkbox').first()).toBeVisible();
      await inspect(page, theme, 'candidate-consent');
      await page.getByRole('checkbox', { name: /Personal Information Consent Notice/ }).check();
      await page.getByRole('checkbox', { name: /Non-Disclosure and Confidentiality Agreement/ }).check();
      await page.getByRole('button', { name: 'Accept NDA & Continue' }).click();
      await expect(page.getByRole('heading', { name: 'Set your password' })).toBeVisible();
      await inspect(page, theme, 'candidate-password');
      await page.getByLabel('New password').fill(world.candidate.password);
      await page.getByLabel('Repeat the password').fill(world.candidate.password);
      await page.getByRole('button', { name: 'Save password' }).click();
      await expect(page.getByRole('heading', { name: 'Your account is ready' })).toBeVisible();
      await signIn(page, world.candidate.email, world.candidate.password);
      await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
      await inspect(page, theme, 'candidate-home');
      await page.context().clearCookies();
      await page.goto('/staff/sign-in');
      await inspect(page, theme, 'staff-sign-in');

      // Nothing comes from another host, and candidates never download the staff sign-in provider.
      expect(requests.filter((url) => !url.startsWith(WEB_ORIGIN) && !url.startsWith('data:'))).toEqual([]);
      expect(requests.filter((url) => /clerk-sign-in/.test(url))).toEqual([]);
    });

    test('coordinator view', async ({ browser, db, world }) => {
      // Long values, because short ones hide tables that push the page sideways.
      const candidate = {
        ...world.candidate,
        name: 'Venkata Subrahmanya Lakshmi Narasimhan Chakravarthy',
        email: `venkata.subrahmanya.lakshmi.narasimhan.${world.candidate.id}@mavericks.test`.toLowerCase(),
      };
      await inviteThroughScreen(browser, db, { ...world, candidate });
      const page = await staffPage(browser, db, world.coordinator.id);
      await settle(page, theme);

      await page.goto(`/staff?batch=${world.batch.id}`);
      await expect(page.getByRole('table')).toContainText(candidate.email);
      await inspect(page, theme, 'coordinator-candidates');
      await page.context().close();
    });

    test('Training Manager view', async ({ browser, db, world }) => {
      const page = await staffPage(browser, db, world.admin.id);
      await settle(page, theme);

      for (const screen of ['people', 'batches', 'documents', 'audit']) {
        await page.goto(`/staff/admin/${screen}`);
        await inspect(page, theme, `manager-${screen}`);
      }
      await page.context().close();
    });
  });
}

test('the chosen theme survives a reload and is set before the application runs', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }).click();
  // With the application held back, only the script in the head can have set the theme.
  await page.route('**/assets/*.js', (route) => route.abort());

  await page.reload();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('the skip link moves focus without losing the token in the address', async ({ page }) => {
  await page.goto('/reset-password#token=not-a-real-token');
  await expect(page.getByLabel('New password')).toBeVisible();

  await page.getByRole('link', { name: 'Skip to content' }).focus();
  await page.keyboard.press('Enter');

  await expect(page.locator('#main')).toBeFocused();
  await expect(page).toHaveURL(/#token=not-a-real-token$/);
  await expect(page.getByLabel('New password')).toBeVisible();
});

test('the coordinator header stays put only where it leaves room, and never hides focus', async ({
  browser,
  db,
  world,
}) => {
  const page = await staffPage(browser, db, world.admin.id);
  await page.goto('/staff');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const header = () =>
    page.evaluate(() => {
      const bar = document.querySelector('.bar') as HTMLElement;
      return {
        position: getComputedStyle(bar).position,
        height: bar.getBoundingClientRect().height,
        padding: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0,
      };
    });

  // 320 by 256 is a 1280 by 1024 screen zoomed to 400%.
  for (const size of [{ width: 320, height: 256 }, { width: 768, height: 900 }]) {
    await page.setViewportSize(size);
    expect((await header()).position, `${size.width} wide`).toBe('static');
  }
  for (const width of [1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const found = await header();
    expect(found.position, `${width} wide`).toBe('sticky');
    expect(found.padding, `${width} wide`).toBeGreaterThanOrEqual(found.height);
  }
  await page.context().close();
});

test('reduced transparency removes every blur', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const session = await page.context().newCDPSession(page);

  await session.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
  });

  await expect.poll(async () => (await layout(page)).blurred).toBe(0);
});
