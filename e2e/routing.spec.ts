import { test, expect } from '@playwright/test';
import { TEST_BUCKETS } from './global-setup';
import { api, ensureProvider, signIn } from './helpers/drive';

test('folder routes decode spaces, percent signs, and encoded slash text once', async ({ page }) => {
  await signIn(page);
  await ensureProvider(page, TEST_BUCKETS[1]);
  await page.goto('/drive');

  const folderNames = ['Berkas Tri Aprilia Lestari', '100%', 'a%2Fb'];
  for (const name of folderNames) {
    const created = await api(page, '/api/files/folder', {
      method: 'POST',
      body: { path: '', name },
    });
    expect(created.status).toBe(200);
  }

  for (const name of folderNames) {
    const requestPromise = page.waitForRequest(
      (request) => {
        if (!request.url().includes('/api/files?')) return false;
        return new URL(request.url()).searchParams.get('prefix') === `${name}/`;
      },
      { timeout: 30_000 },
    );
    await page.goto(`/drive/folder/${encodeURIComponent(name)}`);
    const request = await requestPromise;
    expect(new URL(request.url()).searchParams.get('prefix')).toBe(`${name}/`);
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible({ timeout: 30_000 });
  }

  await page.goto(`/drive/folder/${encodeURIComponent(folderNames[0])}`);
  await expect(page.getByRole('heading', { name: folderNames[0], exact: true })).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(250);
  await page.locator('#drive-file-input').setInputFiles({
    name: 'inside-folder.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('listed through a decoded folder route'),
  });
  await expect(page.getByTestId('drive-entry').filter({ hasText: 'inside-folder.txt' })).toBeVisible({ timeout: 60_000 });
});
