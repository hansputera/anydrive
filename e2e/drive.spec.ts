import { test, expect } from '@playwright/test';
import { TEST_BUCKETS, TEST_EMAIL, TEST_PASSWORD, MINIO_ENDPOINT } from './global-setup';

async function signIn(page: import('@playwright/test').Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(TEST_EMAIL);
  await page.locator('#password').fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/drive/, { timeout: 30_000 });
}

async function addProvider(
  page: import('@playwright/test').Page,
  input: { name: string; type?: string; bucket: string },
) {
  await page.goto('/settings/providers');
  await page.getByRole('button', { name: 'Add provider' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  if (input.type) {
    await dialog.getByRole('combobox').click();
    await page.getByRole('option', { name: input.type }).click();
  }
  await dialog.getByLabel('Display name').fill(input.name);
  await dialog.getByLabel(/^Endpoint/).fill(MINIO_ENDPOINT);
  await dialog.getByLabel('Region').fill('us-east-1');
  await dialog.getByLabel('Bucket').fill(input.bucket);
  await dialog.getByLabel('Access key ID').fill('minioadmin');
  await dialog.getByLabel('Secret access key').fill('minioadmin');
  const pathStyle = dialog.getByRole('switch', { name: /path-style/i });
  if ((await pathStyle.getAttribute('data-state')) !== 'checked') await pathStyle.click();
  await dialog.getByRole('button', { name: 'Add provider' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
}

test('unified drive smoke: auth, providers, direct upload, preview', async ({ page }) => {
  await signIn(page);
  await addProvider(page, { name: 'R2 Local', bucket: TEST_BUCKETS[0] });
  await addProvider(page, { name: 'S3 Local', type: 'Amazon S3', bucket: TEST_BUCKETS[1] });
  await expect(page.getByText('R2 Local').first()).toBeVisible();
  await expect(page.getByText('S3 Local').first()).toBeVisible();

  await page.goto('/drive');
  await expect(page.getByRole('heading', { name: 'My Drive' })).toBeVisible();
  await page.locator('#drive-file-input').setInputFiles({
    name: 'hello.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello from anydrive'),
  });
  const card = page.getByTestId('drive-entry').filter({ hasText: 'hello.txt' });
  await expect(card).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('upload-panel')).toContainText(/Uploaded/i, { timeout: 60_000 });

  await page.locator('#drive-file-input').setInputFiles({
    name: 'large.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(9 * 1024 * 1024 + 25, 7),
  });
  await expect(page.getByTestId('drive-entry').filter({ hasText: 'large.bin' })).toBeVisible({ timeout: 120_000 });

  await page.keyboard.press('ControlOrMeta+a');
  await expect(page.getByText(/items? selected|selected/).first()).toBeVisible();
  await page.keyboard.press('Escape');

  await card.dblclick();
  await expect(page.getByText('hello from anydrive')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Close preview' }).click();

  await page.locator('#drive-file-input').setInputFiles('e2e/fixtures/dummy.pdf');
  const pdfCard = page.getByTestId('drive-entry').filter({ hasText: 'dummy.pdf' });
  await expect(pdfCard).toBeVisible({ timeout: 60_000 });
  await pdfCard.dblclick();
  await expect(page.getByRole('dialog', { name: /Preview dummy.pdf/ })).toBeVisible();
  await expect(page.locator('[role="dialog"] canvas')).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Close preview' }).click();
  await page.getByRole('button', { name: 'Clear selection' }).click();

  await page.getByTestId('view-toggle').click();
  await page.goto('/drive/search?q=hello');
  await expect(page.getByText('hello.txt').first()).toBeVisible({ timeout: 30_000 });
});
