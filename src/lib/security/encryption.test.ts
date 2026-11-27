import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from '@/lib/security/encryption';

describe('credential encryption', () => {
  beforeEach(() => {
    process.env.CREDENTIAL_ENCRYPTION_KEY = 'test-key-for-anydrive';
  });
  afterEach(() => {
    delete process.env.CREDENTIAL_ENCRYPTION_KEY;
  });

  it('roundtrips with AAD', () => {
    const payload = encryptSecret('user-1', 'provider-1', 'super-secret');
    expect(payload).not.toContain('super-secret');
    expect(decryptSecret('user-1', 'provider-1', payload)).toBe('super-secret');
  });

  it('fails for another user/provider and tampering', () => {
    const payload = encryptSecret('user-1', 'provider-1', 'super-secret');
    expect(() => decryptSecret('user-2', 'provider-1', payload)).toThrow();
    expect(() => decryptSecret('user-1', 'provider-2', payload)).toThrow();
    const tampered = `${payload.slice(0, -1)}${payload.endsWith('A') ? 'B' : 'A'}`;
    expect(() => decryptSecret('user-1', 'provider-1', tampered)).toThrow();
  });
});
