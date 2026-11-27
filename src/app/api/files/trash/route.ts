import 'server-only';
import { NextResponse } from 'next/server';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { listProviderConfigs } from '@/lib/firestore/providers';
import { assertActive, getAllTrash, trashFileId, trashFolderId } from '@/lib/firestore/trash';
import { deleteStarsUnder } from '@/lib/firestore/stars';
import { createProviderClient } from '@/lib/s3/client';
import { headObject, listPrefixExists } from '@/lib/s3/operations';
import { parentOf, providerKey } from '@/lib/s3/paths';
import { hasPendingUpload } from '@/lib/upload/pending';
import { bustUserCache } from '@/lib/cache';
import { trashSchema } from '@/lib/validation/files';
import type { TrashRecord } from '@/types/drive';

export const runtime = 'nodejs';
export const maxDuration = 60;

function folderName(path: string): string {
  const value = path.slice(0, -1);
  return value.slice(value.lastIndexOf('/') + 1);
}

export const POST = protectedRoute(async (req, user) => {
  const body = trashSchema.parse(await req.json());
  const db = getAdminDb();
  const records: TrashRecord[] = [];
  const deletedAt = new Date().toISOString();
  const allProviders = await listProviderConfigs(user.uid, false);

  for (const target of body.targets) {
    if (target.kind === 'file') {
      const provider = allProviders.find((item) => item.id === target.providerId);
      if (!provider) throw new ApiError(404, 'NOT_FOUND', 'Provider not found.');
      await assertActive(user.uid, provider.id, target.key);
      if (await hasPendingUpload(user.uid, { providerId: provider.id, key: providerKey(provider.prefix, target.key) })) {
        throw new ApiError(409, 'UPLOAD_IN_PROGRESS', 'An upload to this file is still in progress.');
      }
      const client = await createProviderClient(user.uid, provider);
      const head = await headObject(user.uid, provider, client, providerKey(provider.prefix, target.key));
      if (!head) throw new ApiError(404, 'NOT_FOUND', 'The file no longer exists.');
      const record: TrashRecord = {
        id: trashFileId(provider.id, target.key),
        kind: 'file',
        name: target.name || target.key.slice(target.key.lastIndexOf('/') + 1),
        path: target.key,
        parent: parentOf(target.key),
        providerId: provider.id,
        providerName: provider.name,
        size: head.ContentLength ?? 0,
        deletedAt,
      };
      await db.doc(`users/${user.uid}/trash/${record.id}`).set(record, { merge: true });
      await deleteStarsUnder(user.uid, { path: target.key, providerId: provider.id, exact: true });
      records.push(record);
      continue;
    }

    const path = target.path.endsWith('/') ? target.path : `${target.path}/`;
    await assertActive(user.uid, undefined, path);
    if (await hasPendingUpload(user.uid, { prefix: path })) {
      throw new ApiError(409, 'UPLOAD_IN_PROGRESS', 'An upload inside this folder is still in progress.');
    }
    const containing: { id: string; name: string }[] = [];
    for (const provider of allProviders) {
      if (await listPrefixExists(user.uid, provider, providerKey(provider.prefix, path)).catch(() => false)) {
        containing.push({ id: provider.id, name: provider.name });
      }
    }
    if (!containing.length) throw new ApiError(404, 'NOT_FOUND', 'The folder no longer exists.');
    const id = trashFolderId(path);
    const record: TrashRecord = {
      id,
      kind: 'folder',
      name: target.name || folderName(path),
      path,
      parent: parentOf(path),
      providerIds: containing.map((item) => item.id),
      providerNames: containing.map((item) => item.name),
      size: null,
      deletedAt,
    };
    const allTrash = await getAllTrash(user.uid);
    const descendants = allTrash.filter((item) => item.path.startsWith(path) && item.id !== id);
    for (let index = 0; index < descendants.length; index += 400) {
      const batch = db.batch();
      for (const item of descendants.slice(index, index + 400)) batch.delete(db.doc(`users/${user.uid}/trash/${item.id}`));
      await batch.commit();
    }
    await db.doc(`users/${user.uid}/trash/${id}`).set(record, { merge: true });
    await deleteStarsUnder(user.uid, { path });
    records.push(record);
  }

  bustUserCache(user.uid);
  return NextResponse.json({ records });
});
