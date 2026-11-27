import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { TEST_BUCKETS, TEST_EMAIL } from './global-setup';
import { api, ensureProvider, signIn, signInAs } from './helpers/drive';

const OTHER_EMAIL = 'other@example.com';
const OTHER_PASSWORD = 'anydrive-other-password';
const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'demo-api-key';

async function seedOtherUser(): Promise<void> {
  const signUp = await fetch(
    `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: OTHER_EMAIL, password: OTHER_PASSWORD, returnSecureToken: true }),
    },
  );
  if (signUp.ok) return;
  const body = (await signUp.json()) as { error?: { message?: string } };
  if (!body.error?.message?.includes('EMAIL_EXISTS')) {
    throw new Error(`Could not seed ${OTHER_EMAIL}: ${body.error?.message ?? signUp.status}`);
  }
}

test('sharing: folder invite, guest upload, public file, shared-with-me, revoke', async ({ page, browser }) => {
  await seedOtherUser();
  await signIn(page);
  await ensureProvider(page, TEST_BUCKETS[1]);

  const suffix = randomUUID().slice(0, 8);
  const folderName = `sharing-${suffix}`;
  const ownerFileName = `owner-${suffix}.txt`;
  const ownerText = `owner content ${suffix}`;
  const guestFileName = `guest-${suffix}.txt`;

  const folder = await api<{ folder: { path: string } }>(page, '/api/files/folder', {
    method: 'POST',
    body: { path: '', name: folderName },
  });
  expect(folder.status).toBe(200);
  const folderPath = folder.data.folder.path;

  const init = await api<{ uploadId: string; url: string; provider: { id: string }; key: string; name: string }>(
    page,
    '/api/upload/init',
    {
      method: 'POST',
      body: { path: folderPath, name: ownerFileName, size: Buffer.byteLength(ownerText), contentType: 'text/plain' },
    },
  );
  expect(init.status).toBe(200);
  const put = await page.evaluate(
    async ({ url, text }) => {
      const response = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body: text });
      return response.status;
    },
    { url: init.data.url, text: ownerText },
  );
  expect(put).toBeGreaterThanOrEqual(200);
  expect(put).toBeLessThan(300);
  const finalize = await api(page, '/api/upload/finalize', {
    method: 'POST',
    body: { uploadId: init.data.uploadId },
  });
  expect(finalize.status).toBe(200);

  await page.goto('/drive');
  const folderCard = page.getByTestId('drive-entry').filter({ hasText: folderName }).first();
  await expect(folderCard).toBeVisible({ timeout: 30_000 });
  await folderCard.click();
  await page.getByRole('button', { name: 'Share selected' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Invite people by email')).toBeVisible({ timeout: 30_000 });
  await dialog.getByLabel('Invite people by email').fill(OTHER_EMAIL);
  await dialog.getByRole('button', { name: 'Add email' }).click();
  await expect(dialog.getByText(OTHER_EMAIL)).toBeVisible();
  await dialog.getByRole('combobox', { name: `Role for ${OTHER_EMAIL}` }).click();
  await page.getByRole('option', { name: 'Editor' }).click();
  const shareResponse = page.waitForResponse(
    (response) => response.url().endsWith('/api/shares') && response.request().method() === 'POST',
  );
  await dialog.getByRole('button', { name: 'Create link' }).click();
  const sharePayload = (await (await shareResponse).json()) as {
    shares: { id: string; url: string; role: string; access: string }[];
  };
  await expect(dialog.getByRole('button', { name: 'Copy link' }).first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('Escape');
  const folderLink = sharePayload.shares[0];
  expect(folderLink.access).toBe('restricted');
  expect(folderLink.role).toBe('editor');

  const fileShare = await api<{
    shares: { id: string; url: string }[];
  }>(page, '/api/shares', {
    method: 'POST',
    body: {
      targets: [{ kind: 'file', providerId: init.data.provider.id, key: init.data.key, name: init.data.name }],
      access: 'anyone',
      role: 'viewer',
      allowedEmails: [],
      expiresInSeconds: null,
    },
  });
  expect(fileShare.status).toBe(201);

  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await otherPage.goto(folderLink.url);
  await expect(otherPage.getByRole('heading', { name: folderName })).toBeVisible({ timeout: 30_000 });
  await expect(otherPage.getByText(/This item is shared with specific people/)).toBeVisible();
  await otherPage.getByRole('link', { name: 'Sign in to open' }).click();
  await signInAs(otherPage, OTHER_EMAIL, OTHER_PASSWORD);
  await expect(otherPage).toHaveURL(new RegExp(`/s/.+`), { timeout: 30_000 });
  await expect(otherPage.getByTestId('shared-entry').filter({ hasText: ownerFileName })).toBeVisible({ timeout: 30_000 });

  await otherPage.locator('[data-testid="shared-upload-input"]').setInputFiles({
    name: guestFileName,
    mimeType: 'text/plain',
    buffer: Buffer.from(`guest content ${suffix}`),
  });
  await expect(otherPage.getByTestId('shared-entry').filter({ hasText: guestFileName })).toBeVisible({
    timeout: 60_000,
  });

  await otherPage.goto('/drive/shared');
  await expect(otherPage.getByText(folderName).first()).toBeVisible({ timeout: 30_000 });
  await expect(otherPage.getByText(TEST_EMAIL).first()).toBeVisible();

  const ownerListing = await api<{ entries: { name: string }[] }>(
    page,
    `/api/files?prefix=${encodeURIComponent(folderPath)}&refresh=1`,
  );
  expect(ownerListing.status).toBe(200);
  expect(ownerListing.data.entries.some((entry) => entry.name === guestFileName)).toBe(true);
  await otherContext.close();

  const renamedName = `renamed-${suffix}.txt`;
  const renamed = await api(page, '/api/files/rename', {
    method: 'POST',
    body: { providerId: init.data.provider.id, key: init.data.key, name: renamedName },
  });
  expect(renamed.status).toBe(200);

  const publicContext = await browser.newContext();
  const publicPage = await publicContext.newPage();
  await publicPage.goto(fileShare.data.shares[0].url);
  await expect(publicPage.getByRole('heading', { name: renamedName })).toBeVisible({ timeout: 30_000 });
  await expect(publicPage.getByRole('link', { name: 'Download' }).first()).toBeVisible();
  await publicPage.getByRole('button', { name: 'Open preview' }).click();
  await expect(publicPage.getByText(ownerText)).toBeVisible({ timeout: 30_000 });
  await publicPage.screenshot({ path: test.info().outputPath('share-preview.png') });

  const fileToken = new URL(fileShare.data.shares[0].url).pathname.split('/').pop()!;
  const deniedUpload = await publicPage.evaluate(
    async ({ token }) => {
      const response = await fetch(`/api/share/${encodeURIComponent(token)}/upload/init`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: '', name: 'denied.txt', size: 1, contentType: 'text/plain' }),
      });
      return response.status;
    },
    { token: fileToken },
  );
  expect(deniedUpload).toBe(403);
  await publicContext.close();

  const renamedFolderName = `${folderName}-renamed`;
  const folderRename = await api(page, '/api/files/rename', {
    method: 'POST',
    body: { path: folderPath, name: renamedFolderName },
  });
  expect(folderRename.status).toBe(200);
  await page.goto(folderLink.url);
  await expect(page.getByRole('heading', { name: renamedFolderName })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('shared-entry').filter({ hasText: renamedName })).toBeVisible({ timeout: 30_000 });

  const afterRename = await browser.newContext();
  const afterRenamePage = await afterRename.newPage();
  await afterRenamePage.goto(fileShare.data.shares[0].url);
  await expect(afterRenamePage.getByRole('heading', { name: renamedName })).toBeVisible({ timeout: 30_000 });
  await afterRename.close();

  const revoked = await api(page, `/api/shares/${folderLink.id}`, { method: 'DELETE' });
  expect(revoked.status).toBe(200);
  const check = await browser.newContext();
  const checkPage = await check.newPage();
  await checkPage.goto(folderLink.url);
  await expect(checkPage.getByRole('heading', { name: 'Access unavailable' })).toBeVisible({ timeout: 30_000 });
  await check.close();
});
