import { describe, expect, it } from 'vitest';
import { candidateName } from '@/lib/upload/names';
import { formatBytes, safeNext } from '@/lib/utils';

describe('upload names', () => {
  it('keeps extensions while incrementing names', () => {
    expect(candidateName('report.pdf', 0)).toBe('report.pdf');
    expect(candidateName('report.pdf', 1)).toBe('report (1).pdf');
    expect(candidateName('README', 2)).toBe('README (2)');
    expect(candidateName('archive.tar.gz', 3)).toBe('archive.tar (3).gz');
  });
});

describe('formatting and redirects', () => {
  it('formats bytes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(10 * 1024 * 1024)).toBe('10 MB');
    expect(formatBytes(null)).toBe('—');
  });

  it('rejects unsafe next paths', () => {
    expect(safeNext('/drive/folder/a')).toBe('/drive/folder/a');
    expect(safeNext('//evil.example')).toBe('/drive');
    expect(safeNext('/\\evil.example')).toBe('/drive');
    expect(safeNext('/login?next=x')).toBe('/drive');
    expect(safeNext('https://evil.example')).toBe('/drive');
  });
});
