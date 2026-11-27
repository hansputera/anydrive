import { test, expect } from '@playwright/test';
import { TEST_BUCKETS, TEST_EMAIL, TEST_PASSWORD, MINIO_ENDPOINT } from './global-setup';

const SHOT_DIR = 'test-results/screenshots';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
  'base64',
);

async function signIn(page: import('@playwright/test').Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(TEST_EMAIL);
  await page.locator('#password').fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/drive/, { timeout: 30_000 });
}

async function ensureProviders(page: import('@playwright/test').Page) {
  const providers = await page.evaluate(async () => {
    const response = await fetch('/api/providers');
    return response.json();
  });
  if (providers.providers?.length >= 2) return;
  async function add(name: string, type: string | null, bucket: string) {
    await page.goto('/settings/providers');
    await page.getByRole('button', { name: 'Add provider' }).first().click();
    const dialog = page.getByRole('dialog');
    if (type) {
      await dialog.getByRole('combobox').click();
      await page.getByRole('option', { name: type }).click();
    }
    await dialog.getByLabel('Display name').fill(name);
    await dialog.getByLabel(/^Endpoint/).fill(MINIO_ENDPOINT);
    await dialog.getByLabel('Region').fill('us-east-1');
    await dialog.getByLabel('Bucket').fill(bucket);
    await dialog.getByLabel('Access key ID').fill('minioadmin');
    await dialog.getByLabel('Secret access key').fill('minioadmin');
    const pathStyle = dialog.getByRole('switch', { name: /path-style/i });
    if ((await pathStyle.getAttribute('data-state')) !== 'checked') await pathStyle.click();
    await dialog.getByRole('button', { name: 'Add provider' }).click();
    await expect(dialog).toBeHidden({ timeout: 30_000 });
  }
  if (!providers.providers?.some((provider: { name: string }) => provider.name === 'R2 Local')) {
    await add('R2 Local', null, TEST_BUCKETS[0]);
  }
  if (!providers.providers?.some((provider: { name: string }) => provider.name === 'S3 Local')) {
    await add('S3 Local', 'Amazon S3', TEST_BUCKETS[1]);
  }
}

async function setThemeAndLayout(page: import('@playwright/test').Page, theme: 'light' | 'dark', layout: 'grid' | 'list') {
  await page.evaluate(
    ({ theme, layout }) => {
      localStorage.setItem('anydrive-theme', theme);
      localStorage.setItem('anydrive-view', JSON.stringify({ state: { layout, sortKey: 'name', sortDirection: 'asc' }, version: 0 }));
    },
    { theme, layout },
  );
  await page.reload();
  await expect(page.getByRole('heading', { name: /My Drive|Designs/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('drive-entry').first()).toBeVisible({ timeout: 30_000 });
}

async function overflow(page: import('@playwright/test').Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

test('visual: desktop, tablet, phone, dark and light', async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  await ensureProviders(page);
  await page.goto('/drive');
  await page.waitForTimeout(800);

  const input = page.locator('#drive-file-input');
  await input.setInputFiles([
    { name: 'brief.txt', mimeType: 'text/plain', buffer: Buffer.from('Campaign notes for the launch.') },
    { name: 'swatch.png', mimeType: 'image/png', buffer: PNG },
  ]);
  await expect(page.getByTestId('drive-entry').filter({ hasText: 'brief.txt' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('drive-entry').filter({ hasText: 'swatch.png' })).toBeVisible({ timeout: 60_000 });

  if (!(await page.getByTestId('drive-entry').filter({ hasText: 'Designs' }).count())) {
    await page.getByRole('button', { name: 'New folder' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Folder name').fill('Designs');
    await dialog.getByRole('button', { name: 'Create' }).click();
    await expect(dialog).toBeHidden({ timeout: 30_000 });
  }
  await expect(page.getByTestId('drive-entry').filter({ hasText: 'Designs' })).toBeVisible({ timeout: 30_000 });

  await page.setViewportSize({ width: 1440, height: 900 });
  await setThemeAndLayout(page, 'light', 'grid');
  const headerBox = await page.locator('header').first().boundingBox();
  expect(Math.round(headerBox?.height ?? 0)).toBe(64);
  const sidebarBox = await page.locator('#drive-sidebar').first().boundingBox();
  expect(Math.round(sidebarBox?.width ?? 0)).toBe(260);
  const folderCard = page.getByTestId('drive-entry').filter({ hasText: 'Designs' }).first();
  await folderCard.click();
  await page.waitForTimeout(350);
  const selection = await folderCard.evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(selection).toBe('rgb(194, 231, 255)');
  await page.screenshot({ path: `${SHOT_DIR}/desktop-grid-light.png` });

  await setThemeAndLayout(page, 'dark', 'list');
  await expect(page.getByTestId('drive-list')).toBeVisible();
  await page.screenshot({ path: `${SHOT_DIR}/desktop-list-dark.png` });

  await page.setViewportSize({ width: 820, height: 1180 });
  await setThemeAndLayout(page, 'light', 'list');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByText('AnyDrive v1.0').last()).toBeVisible();
  await page.screenshot({ path: `${SHOT_DIR}/tablet-drawer.png` });
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 390, height: 844 });
  await setThemeAndLayout(page, 'light', 'grid');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  const columns = await page.getByTestId('drive-grid').evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length);
  expect(columns).toBe(2);
  await page.screenshot({ path: `${SHOT_DIR}/phone-grid.png` });
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByPlaceholder('Search in My Drive').last()).toBeVisible();
  await page.getByPlaceholder('Search in My Drive').last().fill('brief');
  await expect(page.getByTestId('search-suggestions')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('search-suggestions').getByText('brief.txt')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOT_DIR}/phone-search.png` });
  await page.getByRole('button', { name: 'Close search' }).click();

  await page.locator('#drive-file-input').setInputFiles({
    name: 'phone-upload.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('uploaded from the phone layout'),
  });
  await expect(page.getByTestId('upload-panel')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('upload-panel')).toContainText('phone-upload.txt');
  await expect(page.getByTestId('upload-panel')).toContainText(/Uploaded/i, { timeout: 60_000 });
  await page.screenshot({ path: `${SHOT_DIR}/phone-upload.png` });
});
