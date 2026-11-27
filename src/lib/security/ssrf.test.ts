import { describe, expect, it } from 'vitest';
import { validateEndpoint } from '@/lib/security/ssrf';

describe('endpoint SSRF policy', () => {
  it('blocks private and link-local endpoints by default', async () => {
    await expect(validateEndpoint('http://169.254.169.254', { allowPrivate: false, resolveDns: false })).rejects.toThrow();
    await expect(validateEndpoint('https://127.0.0.1', { allowPrivate: false, resolveDns: false })).rejects.toThrow();
    await expect(validateEndpoint('https://localhost', { allowPrivate: false, resolveDns: false })).rejects.toThrow();
    await expect(validateEndpoint('https://metadata.google.internal', { allowPrivate: false, resolveDns: false })).rejects.toThrow();
  });

  it('requires HTTPS unless explicitly allowed', async () => {
    await expect(validateEndpoint('http://example.com', { allowPrivate: false, allowInsecure: false, resolveDns: false })).rejects.toThrow();
    await expect(validateEndpoint('https://example.com', { allowPrivate: false, resolveDns: false })).resolves.toBe('https://example.com');
  });

  it('rejects credentials and non-http schemes', async () => {
    await expect(validateEndpoint('ftp://example.com', { resolveDns: false })).rejects.toThrow();
    await expect(validateEndpoint('https://user:pass@example.com', { resolveDns: false })).rejects.toThrow();
  });
});
