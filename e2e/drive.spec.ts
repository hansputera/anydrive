import { test, expect } from '@playwright/test';
import { TEST_BUCKETS } from './global-setup';
import { addProvider, signIn } from './helpers/drive';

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

  await page.locator('#drive-file-input').setInputFiles('e2e/fixtures/sample.docx');
  const docxCard = page.getByTestId('drive-entry').filter({ hasText: 'sample.docx' });
  await expect(docxCard).toBeVisible({ timeout: 60_000 });
  await docxCard.dblclick();
  await expect(page.getByTestId('docx-preview')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('docx-preview').getByText('AnyDrive DOCX preview')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('docx-preview').getByText('Rendered with mammoth and sanitized before display.')).toBeVisible();
  await page.waitForTimeout(350);
  await page.screenshot({ path: 'test-results/screenshots/docx-preview.png' });
  await page.getByRole('button', { name: 'Close preview' }).click();
  await page.getByRole('button', { name: 'Clear selection' }).click();

  await page.locator('#drive-file-input').setInputFiles('e2e/fixtures/photo.jpg');
  await expect(page.getByTestId('drive-entry').filter({ hasText: 'photo.jpg' })).toBeVisible({ timeout: 60_000 });
  const imageVariants = await page.evaluate(async () => {
    const list = await fetch('/api/files?prefix=&refresh=1').then((response) => response.json());
    const file = list.entries.find((entry: { kind: string; name: string }) => entry.kind === 'file' && entry.name === 'photo.jpg');
    if (!file) throw new Error('photo.jpg not found');
    async function measure(variant: 'thumb' | 'preview') {
      const response = await fetch(
        `/api/files/content?providerId=${encodeURIComponent(file.providerId)}&key=${encodeURIComponent(file.key)}&variant=${variant}`,
      );
      const bytes = new Uint8Array(await response.arrayBuffer()).byteLength;
      return { status: response.status, type: response.headers.get('content-type'), cache: response.headers.get('cache-control'), bytes };
    }
    return { source: file.size, thumb: await measure('thumb'), preview: await measure('preview') };
  });
  expect(imageVariants.thumb.status).toBe(200);
  expect(imageVariants.preview.status).toBe(200);
  expect(imageVariants.thumb.type).toBe('image/webp');
  expect(imageVariants.preview.type).toBe('image/webp');
  expect(imageVariants.thumb.bytes).toBeLessThan(imageVariants.source);
  expect(imageVariants.preview.bytes).toBeLessThan(imageVariants.source);
  expect(imageVariants.thumb.cache).toContain('max-age=600');

  await page.getByTestId('view-toggle').click();
  await page.goto('/drive/search?q=hello');
  await expect(page.getByText('hello.txt').first()).toBeVisible({ timeout: 30_000 });
});
