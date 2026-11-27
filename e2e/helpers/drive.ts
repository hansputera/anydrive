import { expect, type Page } from '@playwright/test';
import { MINIO_ENDPOINT, TEST_EMAIL, TEST_PASSWORD } from '../global-setup';

export async function signIn(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(TEST_EMAIL);
  await page.locator('#password').fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/drive/, { timeout: 30_000 });
}

export async function signInAs(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

export async function addProvider(
  page: Page,
  input: { name: string; type?: string; bucket: string },
): Promise<void> {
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

export async function ensureProvider(page: Page, bucket: string): Promise<void> {
  const current = await api<{ providers: unknown[] }>(page, '/api/providers');
  if (current.status === 200 && current.data.providers.length > 0) return;
  await addProvider(page, { name: `S3 E2E ${Date.now()}`, type: 'Amazon S3', bucket });
}

export type ApiResult<T> = { status: number; data: T };

export async function api<T = unknown>(
  page: Page,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<ApiResult<T>> {
  return page.evaluate(
    async ({ path, method, body }) => {
      const response = await fetch(path, {
        method: method ?? 'GET',
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      let data: unknown = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      return { status: response.status, data: data as T };
    },
    { path, method: init.method, body: init.body },
  );
}
