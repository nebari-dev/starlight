import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const PAGE = '/guides/deployment/build/';
const SOURCE = readFileSync(
  join(import.meta.dirname, '../src/content/docs/guides/deployment/build.mdx'),
  'utf8',
);

test('the copy button copies the page source and announces it', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(PAGE);

  const widget = page.locator('nebari-copy-page');
  const button = page.getByRole('button', { name: 'Copy page as Markdown' });
  await button.click();

  await expect(widget).toHaveAttribute('data-state', 'copied');
  await expect(button.locator('svg:visible')).toHaveClass(
    /nbr-copy-icon--copied/,
  );
  await expect(widget.locator('[aria-live]')).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    SOURCE,
  );

  await expect(widget).toHaveAttribute('data-state', 'idle');
  await expect(button.locator('svg:visible')).toHaveClass(
    /nbr-copy-icon--idle/,
  );
});

test('the copy button falls back to writeText without ClipboardItem', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'ClipboardItem');
  });
  await page.goto(PAGE);
  await page.locator('.nbr-copy-page button').click();
  await expect(page.locator('nebari-copy-page')).toHaveAttribute(
    'data-state',
    'copied',
  );
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    SOURCE,
  );
});

test('the copy button reports failure without throwing', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  // Insecure contexts have no navigator.clipboard at all.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  await page.goto(PAGE);
  const widget = page.locator('nebari-copy-page');
  await widget.locator('button').click();
  await expect(widget).toHaveAttribute('data-state', 'failed');
  await expect(widget.locator('[aria-live]')).toHaveText('Copy failed');
  expect(errors).toEqual([]);
});

test('splash pages have no copy button', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('nebari-copy-page')).toHaveCount(0);
});
