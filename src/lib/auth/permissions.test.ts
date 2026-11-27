import { describe, expect, it } from 'vitest';
import { isProviderAdmin, parseProviderAdminEmails } from './permissions';

describe('provider admin permissions', () => {
  it('denies provider management when no admins are configured', () => {
    expect(isProviderAdmin('anyone@example.com', [])).toBe(false);
    expect(isProviderAdmin(null, [])).toBe(false);
  });

  it('normalizes, deduplicates, and lowercases an allowlist', () => {
    expect(
      parseProviderAdminEmails([' Owner@Example.com', 'second@example.com', 'owner@example.com', '', 42]),
    ).toEqual(['owner@example.com', 'second@example.com']);
    expect(parseProviderAdminEmails('owner@example.com')).toEqual([]);
  });

  it('allows only listed, verified emails', () => {
    const admins = ['owner@example.com', 'second@example.com'];
    expect(isProviderAdmin('owner@example.com', admins)).toBe(true);
    expect(isProviderAdmin('OWNER@example.com', admins)).toBe(true);
    expect(isProviderAdmin('second@example.com', admins)).toBe(true);
    expect(isProviderAdmin('other@example.com', admins)).toBe(false);
    expect(isProviderAdmin(null, admins)).toBe(false);
    expect(isProviderAdmin('owner@example.com', admins, false)).toBe(false);
  });
});
