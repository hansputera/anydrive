import 'server-only';
import { NextResponse } from 'next/server';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { getProviderConfig, listProviderConfigs } from '@/lib/firestore/providers';
import { getAllTrash, toTrashRecord } from '@/lib/firestore/trash';
import { createProviderClient } from '@/lib/s3/client';
import { deleteKeys, listAllObjects } from '@/lib/s3/operations';
import { providerKey } from '@/lib/s3/paths';
import { hasPendingUpload } from '@/lib/upload/pending';
import { adjustProviderStorage } from '@/lib/usage/state';
import { bustUserCache } from '@/lib/cache';
import { idsSchema } from '@/lib/validation/files';
import type { ProviderFailure } from '@/types/drive';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const POST = protectedRoute(async (req, user) => {
  const { ids } = idsSchema.parse(await req.json());
  const db = getAdminDb();
  const records = [];
  for (const id of ids) {
    const doc = await db.doc(`users/${user.uid}/trash/${id}`).get();
    if (doc.exists) records.push(toTrashRecord(doc.id, doc.data() ?? {}));
  }
  for (const record of records) {
    if (await hasPendingUpload(user.uid, { providerId: record.providerId, prefix: record.path })) {
      throw new ApiError(409, 'UPLOAD_IN_PROGRESS', 'An upload is still using an item in the trash.');
    }
  }

  const errors: ProviderFailure[] = [];
  let freedBytes = 0;
  let purged = 0;
  const remaining: string[] = [];
  const allProviders = await listProviderConfigs(user.uid, false);

  for (const record of records) {
    try {
      if (record.kind === 'file' && record.providerId) {
        const provider = await getProviderConfig(user.uid, record.providerId);
          if (provider) {
            const client = await createProviderClient(user.uid, provider);
            await deleteKeys(user.uid, provider, client, [providerKey(provider.prefix, record.path)]);
            if (record.size) {
              freedBytes += record.size;
              await adjustProviderStorage(user.uid, provider.id, -record.size, -1);
            }
          }
      } else {
        let partial = false;
        for (const provider of allProviders) {
          const result = await listAllObjects(user.uid, provider, providerKey(provider.prefix, record.path), 10_000);
          if (!result.items.length) continue;
          const client = await createProviderClient(user.uid, provider);
          await deleteKeys(user.uid, provider, client, result.items.map((item) => item.key));
          const bytes = result.items.reduce((sum, item) => sum + item.size, 0);
          freedBytes += bytes;
          await adjustProviderStorage(user.uid, provider.id, -bytes, -result.items.length);
          if (result.truncated) partial = true;
        }
        if (partial) {
          remaining.push(record.id);
          errors.push({
            providerId: 'multiple',
            providerName: 'Folder purge',
            code: 'PARTIAL_PURGE',
            message: 'The folder was larger than one purge batch. Run Empty trash again to continue.',
          });
          continue;
        }
        const trash = await getAllTrash(user.uid);
        const descendants = trash.filter((item) => item.path.startsWith(record.path) && item.id !== record.id);
        const batch = db.batch();
        for (const item of descendants) batch.delete(db.doc(`users/${user.uid}/trash/${item.id}`));
        await batch.commit();
      }
      await db.doc(`users/${user.uid}/trash/${record.id}`).delete();
      purged += 1;
    } catch (error) {
      errors.push({
        providerId: record.providerId ?? 'multiple',
        providerName: record.providerName ?? 'Provider',
        code: 'PURGE_FAILED',
        message: error instanceof Error ? error.message.slice(0, 200) : 'Permanent deletion failed.',
      });
      remaining.push(record.id);
    }
  }

  bustUserCache(user.uid);
  return NextResponse.json({ purged, freedBytes, providerErrors: errors, remaining });
});
