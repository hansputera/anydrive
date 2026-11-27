import { describe, expect, it } from 'vitest';
import {
  assertLogicalKey,
  joinPath,
  logicalKey,
  normalizeFolderPath,
  normalizeRemotePrefix,
  parentOf,
  providerKey,
  safeName,
} from '@/lib/s3/paths';

describe('path helpers', () => {
  it('normalizes folder paths and strips provider prefixes', () => {
    expect(normalizeFolderPath('/a//b/')).toBe('a/b/');
    expect(parentOf('a/b/c.txt')).toBe('a/b/');
    expect(joinPath('a/b/', 'c.txt')).toBe('a/b/c.txt');
    expect(providerKey('drive/', 'a/b.txt')).toBe('drive/a/b.txt');
    expect(logicalKey('drive/', 'drive/a/b.txt')).toBe('a/b.txt');
    expect(normalizeRemotePrefix('/drive//nested/')).toBe('drive/nested/');
  });

  it('rejects traversal and reserved prefixes', () => {
    expect(() => normalizeFolderPath('a/../b/')).toThrow();
    expect(() => normalizeRemotePrefix('__anydrive_x/')).toThrow();
    expect(() => safeName('..')).toThrow();
    expect(() => safeName('a/b')).toThrow();
    expect(() => assertLogicalKey('a//b')).toThrow();
  });
});
