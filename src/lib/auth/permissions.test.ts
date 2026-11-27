import { describe, expect, it } from 'vitest';
import { isProviderAdmin, parseProviderAdminEmails } from './permissions';

describe('provider admin permissions', () => {
  it('keeps provider management open when no allowlist is configured', () => {
    expect(isProviderAdmin(null, '')).toBe(true);
    expect(isProviderAdmin('anyone@example.com', '   ')).toBe(true);
    expect(isProviderAdmin('anyone@example.com', undefined)).toBe(true);
  });

  it('normalizes a comma-separated allowlist', () => {
    expect(parseProviderAdminEmails(' Owner@Example.com, second@example.com , ')).toEqual([
      'owner@example.com',
      'second@example.com',
    ]);
  });

  it('is deny-by-default once an allowlist is configured', () => {
    expect(isProviderAdmin('owner@example.com', 'owner@example.com')).toBe(true);
    expect(isProviderAdmin('OWNER@example.com', 'owner@example.com')).toBe(true);
    expect(isProviderAdmin('other@example.com', 'owner@example.com')).toBe(false);
    expect(isProviderAdmin(null, 'owner@example.com')).toBe(false);
  });

  it('requires a verified email when an allowlist is configured', () => {
    expect(isProviderAdmin('owner@example.com', 'owner@example.com', false)).toBe(false);
    expect(isProviderAdmin('owner@example.com', '', false)).toBe(true);
  });
});
