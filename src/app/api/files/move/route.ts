import 'server-only';
import { NextResponse } from 'next/server';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { getProviderConfig } from '@/lib/firestore/providers';
import { assertActive } from '@/lib/firestore/trash';
import { updateStarsForFileMove, updateStarsForFolderMove } from '@/lib/firestore/stars';
import { updateSharesForFileMove, updateSharesForFolderMove } from '@/lib/shares';
import { createProviderClient } from '@/lib/s3/client';
import { copyObject, deleteObject } from '@/lib/s3/copy';
import { headObject } from '@/lib/s3/operations';
import { assertLogicalKey, fileNameOf, normalizeFolderPath, parentOf, providerKey, validateS3KeyLength } from '@/lib/s3/paths';
import { hasPendingUpload } from '@/lib/upload/pending';
import { bustUserCache } from '@/lib/cache';
import { moveSchema } from '@/lib/validation/files';
import {
  assertFolderActive,
  assertNoPendingUnder,
  assertNoTrashUnder,
  assertTargetMissing,
  buildFolderPlan,
  executeFolderTransfer,
} from '@/lib/s3/folder-ops';

export const runtime = 'nodejs';
export const maxDuration = 300;

function folderName(path: string): string {
  const withoutSlash = path.slice(0, -1);
  return withoutSlash.slice(withoutSlash.lastIndexOf('/') + 1);
}

export const POST = protectedRoute(async (req, user) => {
  const raw = moveSchema.parse(await req.json());

  if ('providerId' in raw) {
    const provider = await getProviderConfig(user.uid, raw.providerId);
    if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
    const key = assertLogicalKey(raw.key);
    const destinationFolder = normalizeFolderPath(raw.destinationFolder);
    if (destinationFolder === parentOf(key)) throw new ApiError(400, 'NO_OP', 'The file is already in that folder.');
    const targetKey = `${destinationFolder}${fileNameOf(key)}`;
    validateS3KeyLength(provider.prefix, targetKey);
    await assertActive(user.uid, provider.id, key);
    await assertActive(user.uid, undefined, destinationFolder);
    await assertActive(user.uid, provider.id, targetKey);
    if (await hasPendingUpload(user.uid, { key: providerKey(provider.prefix, targetKey) })) {
      throw new ApiError(409, 'UPLOAD_IN_PROGRESS', 'An upload is already using that name.');
    }
    const client = await createProviderClient(user.uid, provider);
    if (await headObject(user.uid, provider, client, providerKey(provider.prefix, targetKey))) {
      throw new ApiError(409, 'PATH_EXISTS', 'A file already has that name in the destination.');
    }
    const sourceHead = await headObject(user.uid, provider, client, providerKey(provider.prefix, key));
    if (!sourceHead) throw new ApiError(404, 'NOT_FOUND', 'The file no longer exists.');
    await copyObject(user.uid, provider, client, providerKey(provider.prefix, key), providerKey(provider.prefix, targetKey), {
      size: sourceHead.ContentLength ?? 0,
      sourceEtag: sourceHead.ETag,
    });
    await deleteObject(user.uid, provider, client, providerKey(provider.prefix, key));
    await updateStarsForFileMove(user.uid, provider.id, key, targetKey);
    await updateSharesForFileMove(user.uid, provider.id, key, targetKey, fileNameOf(targetKey)).catch((error: unknown) =>
      console.error('[shares] file move sync failed', error instanceof Error ? error.message : 'failed'),
    );
    bustUserCache(user.uid);
    return NextResponse.json({
      entry: {
        kind: 'file',
        id: `${provider.id}:${targetKey}`,
        providerId: provider.id,
        providerName: provider.name,
        providerType: provider.type,
        key: targetKey,
        name: fileNameOf(targetKey),
        parent: destinationFolder,
        size: sourceHead.ContentLength ?? 0,
        lastModified: new Date().toISOString(),
        etag: sourceHead.ETag?.replace(/"/g, '') ?? null,
        contentType: sourceHead.ContentType ?? null,
      },
    });
  }

  const path = raw.path.endsWith('/') ? raw.path : `${raw.path}/`;
  const destinationFolder = normalizeFolderPath(raw.destinationFolder);
  const name = folderName(path);
  const target = `${destinationFolder}${name}/`;
  if (target === path) throw new ApiError(400, 'NO_OP', 'The folder is already in that location.');
  if (target.startsWith(path)) throw new ApiError(400, 'DESTINATION_INSIDE_SOURCE', 'A folder cannot be moved inside itself.');
  await assertFolderActive(user.uid, path);
  await assertFolderActive(user.uid, destinationFolder);
  await assertFolderActive(user.uid, target);
  await assertNoTrashUnder(user.uid, path);
  await assertNoPendingUnder(user.uid, [path, target]);
  await assertTargetMissing(user.uid, target);
  const plan = await buildFolderPlan(user.uid, path);
  if (plan.total === 0) throw new ApiError(404, 'NOT_FOUND', 'The folder no longer exists.');
  await executeFolderTransfer(user.uid, path, target, plan.plans);
  await updateStarsForFolderMove(user.uid, path, target);
  await updateSharesForFolderMove(user.uid, path, target, name).catch((error: unknown) =>
    console.error('[shares] folder move sync failed', error instanceof Error ? error.message : 'failed'),
  );
  bustUserCache(user.uid);
  return NextResponse.json({ path: target, moved: plan.total });
});
