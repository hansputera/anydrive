import 'server-only';
import { NextResponse } from 'next/server';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { getProviderConfig } from '@/lib/firestore/providers';
import { createProviderClient } from '@/lib/s3/client';
import { headObject } from '@/lib/s3/operations';
import { releaseUploadLock } from '@/lib/upload/locks';
import { releaseR2Upload, r2AccountId } from '@/lib/usage/r2';
import { recordR2 } from '@/lib/usage/record';
import { adjustProviderStorage } from '@/lib/usage/state';
import { uploadIdSchema } from '@/lib/validation/upload';
import { bustUserCache } from '@/lib/cache';
import type { UploadSession } from '@/types/usage';

export const runtime = 'nodejs';

export const POST = protectedRoute(async (req, user) => {
  const body = uploadIdSchema.parse(await req.json());
  const ref = getAdminDb().doc(`users/${user.uid}/uploads/${body.uploadId}`);
  const doc = await ref.get();
  if (!doc.exists) throw new ApiError(404, 'NOT_FOUND', 'Upload session not found.');
  const session = doc.data() as UploadSession & { logicalKey?: string };
  if (session.mode !== 'single') throw new ApiError(400, 'VALIDATION', 'This upload is not a single PUT.');
  if (new Date(session.expiresAt).getTime() < Date.now()) {
    throw new ApiError(410, 'UPLOAD_EXPIRED', 'This upload session expired. Start the upload again.');
  }
  const provider = await getProviderConfig(user.uid, session.providerId);
  if (!provider) throw new ApiError(404, 'NOT_FOUND', 'Provider not found.');
  const client = await createProviderClient(user.uid, provider);
  let head = await headObject(user.uid, provider, client, session.key);
  if (!head) head = await headObject(user.uid, provider, client, session.key);
  const actualSize = head?.ContentLength ?? session.size;
  await recordR2(user.uid, provider, { classA: 1 });
  await adjustProviderStorage(user.uid, session.providerId, actualSize, 1);
  if (session.reserved && provider.type === 'r2' && provider.endpoint) {
    await releaseR2Upload(user.uid, r2AccountId(provider.endpoint), session.id, {
      bytes: session.size,
      classA: session.estimatedClassAOps,
    }).catch(() => undefined);
  }
  if (session.lockId) await releaseUploadLock(user.uid, session.lockId);
  await ref.delete();
  bustUserCache(user.uid);
  const key = session.logicalKey ?? session.key;
  return NextResponse.json({
    entry: {
      kind: 'file',
      id: `${provider.id}:${key}`,
      providerId: provider.id,
      providerName: provider.name,
      providerType: provider.type,
      key,
      name: key.slice(key.lastIndexOf('/') + 1),
      parent: key.slice(0, key.lastIndexOf('/') + 1),
      size: actualSize,
      lastModified: head?.LastModified?.toISOString() ?? new Date().toISOString(),
      etag: head?.ETag?.replace(/"/g, '') ?? null,
      contentType: head?.ContentType ?? session.contentType,
      warning: head ? undefined : 'size unverified',
    },
  });
});
