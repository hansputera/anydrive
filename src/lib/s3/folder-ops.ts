import 'server-only';
import { ApiError } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { listProviderConfigs } from '@/lib/firestore/providers';
import { createProviderClient } from '@/lib/s3/client';
import { copyObject } from '@/lib/s3/copy';
import { deleteKeys, listAllObjects, listPrefixExists } from '@/lib/s3/operations';
import { transferFolder, FolderCopyError, FolderDeleteError } from '@/lib/s3/folder-transfer';
import { MAX_FOLDER_TRANSFER_OBJECTS } from '@/lib/constants';
import { assertActive } from '@/lib/firestore/trash';
import { hasPendingUpload } from '@/lib/upload/pending';
import type { ProviderConfig } from '@/types/provider';

export type ProviderFolderPlan = {
  provider: ProviderConfig;
  keys: { key: string; size: number }[];
};

export async function assertNoTrashUnder(uid: string, prefix: string): Promise<void> {
  const snapshot = await getAdminDb().collection(`users/${uid}/trash`).get();
  if (snapshot.docs.some((doc) => String(doc.data().path ?? '').startsWith(prefix))) {
    throw new ApiError(
      409,
      'TRASHED_DESCENDANTS',
      'This folder has items in the trash. Restore or permanently delete them first.',
    );
  }
}

export async function assertNoPendingUnder(uid: string, prefixes: string[]): Promise<void> {
  for (const prefix of prefixes) {
    if (await hasPendingUpload(uid, { prefix })) {
      throw new ApiError(409, 'UPLOAD_IN_PROGRESS', 'Wait for uploads in this folder to finish first.');
    }
  }
}

export async function assertTargetMissing(uid: string, targetPrefix: string): Promise<void> {
  const providers = await listProviderConfigs(uid, false);
  for (const provider of providers) {
    if (await listPrefixExists(uid, provider, `${provider.prefix}${targetPrefix}`)) {
      throw new ApiError(409, 'PATH_EXISTS', 'A folder or file already has that name.');
    }
  }
}

export async function buildFolderPlan(
  uid: string,
  sourcePrefix: string,
): Promise<{ plans: ProviderFolderPlan[]; total: number }> {
  const providers = await listProviderConfigs(uid, false);
  const plans: ProviderFolderPlan[] = [];
  let total = 0;
  for (const provider of providers) {
    const result = await listAllObjects(
      uid,
      provider,
      `${provider.prefix}${sourcePrefix}`,
      MAX_FOLDER_TRANSFER_OBJECTS + 1,
    );
    if (result.items.length) plans.push({ provider, keys: result.items });
    total += result.items.length;
    if (total > MAX_FOLDER_TRANSFER_OBJECTS) {
      throw new ApiError(
        413,
        'FOLDER_TOO_LARGE',
        `Folders are limited to ${MAX_FOLDER_TRANSFER_OBJECTS.toLocaleString()} objects for rename or move. Move subfolders instead.`,
      );
    }
  }
  return { plans, total };
}

export async function executeFolderTransfer(
  uid: string,
  sourcePrefix: string,
  targetPrefix: string,
  plans: ProviderFolderPlan[],
): Promise<void> {
  for (const plan of plans) {
    const client = await createProviderClient(uid, plan.provider);
    try {
      await transferFolder(
        plan.keys.map((item) => item.key),
        `${plan.provider.prefix}${sourcePrefix}`,
        `${plan.provider.prefix}${targetPrefix}`,
        {
          copyOne: async (sourceKey, targetKey) => {
            const size = plan.keys.find((item) => item.key === sourceKey)?.size ?? 0;
            await copyObject(uid, plan.provider, client, sourceKey, targetKey, { size });
          },
          deleteMany: async (keys) => {
            await deleteKeys(uid, plan.provider, client, keys);
          },
        },
      );
    } catch (error) {
      if (error instanceof FolderCopyError) throw new ApiError(502, 'FOLDER_COPY_FAILED', error.message);
      if (error instanceof FolderDeleteError) throw new ApiError(502, 'FOLDER_DELETE_FAILED', error.message);
      throw error;
    }
  }
}

export async function assertFolderActive(uid: string, path: string): Promise<void> {
  await assertActive(uid, undefined, path);
}
