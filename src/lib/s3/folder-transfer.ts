import { FOLDER_COPY_CONCURRENCY } from '@/lib/constants';

export type FolderTransferHooks = {
  copyOne: (sourceKey: string, targetKey: string) => Promise<void>;
  deleteMany: (keys: string[]) => Promise<void>;
};

export class FolderCopyError extends Error {
  code = 'FOLDER_COPY_FAILED';
  constructor() {
    super('The folder could not be copied completely. The source is unchanged.');
  }
}

export class FolderDeleteError extends Error {
  code = 'FOLDER_DELETE_FAILED';
  constructor() {
    super('The copy is complete, but the old folder could not be deleted. Delete it manually.');
  }
}

export async function transferFolder(
  keys: string[],
  sourcePrefix: string,
  targetPrefix: string,
  hooks: FolderTransferHooks,
): Promise<{ moved: number }> {
  const created: string[] = [];
  let failed = false;
  let cursor = 0;
  const workers = Array.from({ length: Math.min(FOLDER_COPY_CONCURRENCY, keys.length) }, async () => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= keys.length) return;
      const sourceKey = keys[index];
      const targetKey = `${targetPrefix}${sourceKey.slice(sourcePrefix.length)}`;
      try {
        await hooks.copyOne(sourceKey, targetKey);
        created.push(targetKey);
      } catch {
        failed = true;
        return;
      }
    }
  });
  await Promise.all(workers);
  if (failed) {
    await hooks.deleteMany(created).catch(() => undefined);
    throw new FolderCopyError();
  }
  try {
    await hooks.deleteMany(keys);
  } catch {
    throw new FolderDeleteError();
  }
  return { moved: keys.length };
}
