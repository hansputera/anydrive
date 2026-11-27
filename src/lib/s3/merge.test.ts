import { describe, expect, it } from 'vitest';
import type { DriveEntry } from '@/types/drive';
import { mergeEntries } from '@/lib/s3/merge';

function file(providerId: string, key: string): DriveEntry {
  return {
    kind: 'file',
    id: `${providerId}:${key}`,
    providerId,
    providerName: providerId,
    providerType: 'custom',
    key,
    name: key.slice(key.lastIndexOf('/') + 1),
    parent: key.slice(0, key.lastIndexOf('/') + 1),
    size: 10,
    lastModified: '2026-01-01T00:00:00.000Z',
    etag: null,
    contentType: null,
  };
}

function folder(path: string, providerId: string): DriveEntry {
  return {
    kind: 'folder',
    id: `folder:${path}`,
    name: path.slice(0, -1).split('/').at(-1) ?? '',
    path,
    parent: path.slice(0, path.lastIndexOf('/', path.length - 2) + 1),
    providerIds: [providerId],
    providerNames: [providerId],
    providerTypes: ['custom'],
    lastModified: null,
  };
}

describe('mergeEntries', () => {
  it('unions folders across providers and preserves duplicate files', () => {
    const merged = mergeEntries([
      folder('docs/', 'a'),
      folder('docs/', 'b'),
      file('a', 'docs/report.pdf'),
      file('b', 'docs/report.pdf'),
      file('a', 'README.md'),
    ]);
    const docs = merged.find((entry) => entry.kind === 'folder' && entry.path === 'docs/');
    expect(docs?.kind).toBe('folder');
    if (docs?.kind === 'folder') expect(docs.providerIds).toEqual(['a', 'b']);
    expect(merged.filter((entry) => entry.kind === 'file' && entry.name === 'report.pdf')).toHaveLength(2);
    expect(merged[0].kind).toBe('folder');
  });
});
