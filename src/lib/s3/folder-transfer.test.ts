import { describe, expect, it } from 'vitest';
import { FolderCopyError, FolderDeleteError, transferFolder } from '@/lib/s3/folder-transfer';

describe('folder transfer', () => {
  it('leaves the source untouched and rolls back targets when a copy fails', async () => {
    const copies: string[] = [];
    const deletes: string[][] = [];
    await expect(
      transferFolder(['src/a', 'src/b', 'src/c'], 'src/', 'dst/', {
        copyOne: async (source, target) => {
          if (source === 'src/b') throw new Error('boom');
          copies.push(target);
        },
        deleteMany: async (keys) => {
          deletes.push(keys);
        },
      }),
    ).rejects.toBeInstanceOf(FolderCopyError);
    expect(deletes.flat().sort()).toEqual(copies.sort());
    expect(deletes.flat().every((key) => key.startsWith('dst/'))).toBe(true);
  });

  it('deletes sources only after every copy succeeds', async () => {
    const events: string[] = [];
    const result = await transferFolder(['src/a', 'src/b'], 'src/', 'dst/', {
      copyOne: async (_source, target) => {
        events.push(`copy:${target}`);
      },
      deleteMany: async (keys) => {
        events.push(`delete:${keys.join(',')}`);
      },
    });
    expect(result.moved).toBe(2);
    expect(events.slice(0, 2).every((event) => event.startsWith('copy:'))).toBe(true);
    expect(events[2]).toBe('delete:src/a,src/b');
  });

  it('reports delete failures after the complete copy', async () => {
    await expect(
      transferFolder(['src/a'], 'src/', 'dst/', {
        copyOne: async () => undefined,
        deleteMany: async () => {
          throw new Error('denied');
        },
      }),
    ).rejects.toBeInstanceOf(FolderDeleteError);
  });
});
