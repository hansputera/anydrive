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
import {
  assertLogicalKey,
  joinPath,
  parentOf,
  providerKey,
  safeName,
  validateS3KeyLength,
} from '@/lib/s3/paths';
import { hasPendingUpload } from '@/lib/upload/pending';
import { bustUserCache } from '@/lib/cache';
import { renameSchema } from '@/lib/validation/files';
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

export const POST = protectedRoute(async (req, user) => {
  const raw = renameSchema.parse(await req.json());

  if ('providerId' in raw) {
    const provider = await getProviderConfig(user.uid, raw.providerId);
    if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
    const key = assertLogicalKey(raw.key);
    const name = safeName(raw.name);
    const targetKey = joinPath(parentOf(key), name);
    validateS3KeyLength(provider.prefix, targetKey);
    if (targetKey === key) throw new ApiError(409, 'PATH_EXISTS', 'The file already has that name.');
    await assertActive(user.uid, provider.id, key);
    await assertActive(user.uid, undefined, parentOf(key));
    if (await hasPendingUpload(user.uid, { key: providerKey(provider.prefix, targetKey) })) {
      throw new ApiError(409, 'UPLOAD_IN_PROGRESS', 'An upload is already using that name.');
    }
    const client = await createProviderClient(user.uid, provider);
    if (await headObject(user.uid, provider, client, providerKey(provider.prefix, targetKey))) {
      throw new ApiError(409, 'PATH_EXISTS', 'A file already has that name.');
    }
    const sourceHead = await headObject(user.uid, provider, client, providerKey(provider.prefix, key));
    if (!sourceHead) throw new ApiError(404, 'NOT_FOUND', 'The file no longer exists.');
    await copyObject(user.uid, provider, client, providerKey(provider.prefix, key), providerKey(provider.prefix, targetKey), {
      size: sourceHead.ContentLength ?? 0,
      sourceEtag: sourceHead.ETag,
    });
    await deleteObject(user.uid, provider, client, providerKey(provider.prefix, key));
    await updateStarsForFileMove(user.uid, provider.id, key, targetKey);
    await updateSharesForFileMove(user.uid, provider.id, key, targetKey, name).catch((error: unknown) =>
      console.error('[shares] file rename sync failed', error instanceof Error ? error.message : 'failed'),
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
        name,
        parent: parentOf(targetKey),
        size: sourceHead.ContentLength ?? 0,
        lastModified: new Date().toISOString(),
        etag: sourceHead.ETag?.replace(/"/g, '') ?? null,
        contentType: sourceHead.ContentType ?? null,
      },
    });
  }

  const path = raw.path.endsWith('/') ? raw.path : `${raw.path}/`;
  const name = safeName(raw.name);
  const target = `${joinPath(parentOf(path), name)}/`;
  if (target === path) throw new ApiError(409, 'PATH_EXISTS', 'The folder already has that name.');
  await assertFolderActive(user.uid, path);
  await assertFolderActive(user.uid, target);
  await assertNoTrashUnder(user.uid, path);
  await assertNoPendingUnder(user.uid, [path, target]);
  await assertTargetMissing(user.uid, target);
  const plan = await buildFolderPlan(user.uid, path);
  if (plan.total === 0) throw new ApiError(404, 'NOT_FOUND', 'The folder no longer exists.');
  await executeFolderTransfer(user.uid, path, target, plan.plans);
  await updateStarsForFolderMove(user.uid, path, target);
  await updateSharesForFolderMove(user.uid, path, target, name).catch((error: unknown) =>
    console.error('[shares] folder rename sync failed', error instanceof Error ? error.message : 'failed'),
  );
  bustUserCache(user.uid);
  return NextResponse.json({ path: target, moved: plan.total });
});
