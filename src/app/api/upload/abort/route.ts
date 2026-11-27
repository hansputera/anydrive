import 'server-only';
import { NextResponse } from 'next/server';
import { AbortMultipartUploadCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { protectedRoute } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { getProviderConfig } from '@/lib/firestore/providers';
import { createProviderClient } from '@/lib/s3/client';
import { releaseUploadLock } from '@/lib/upload/locks';
import { releaseR2Upload, r2AccountId } from '@/lib/usage/r2';
import { uploadIdSchema } from '@/lib/validation/upload';
import type { UploadSession } from '@/types/usage';

export const runtime = 'nodejs';

export const POST = protectedRoute(async (req, user) => {
  const body = uploadIdSchema.parse(await req.json());
  const ref = getAdminDb().doc(`users/${user.uid}/uploads/${body.uploadId}`);
  const doc = await ref.get();
  if (!doc.exists) return NextResponse.json({ ok: true });
  const session = doc.data() as UploadSession;
  const provider = await getProviderConfig(user.uid, session.providerId);
  if (provider) {
    const client = await createProviderClient(user.uid, provider);
    if (session.mode === 'multipart' && session.s3UploadId) {
      await client
        .send(
          new AbortMultipartUploadCommand({
            Bucket: provider.bucket,
            Key: session.key,
            UploadId: session.s3UploadId,
          }),
        )
        .catch(() => undefined);
    } else {
      await client
        .send(new DeleteObjectCommand({ Bucket: provider.bucket, Key: session.key }))
        .catch(() => undefined);
    }
    if (session.reserved && provider.type === 'r2' && provider.endpoint) {
      await releaseR2Upload(user.uid, r2AccountId(provider.endpoint), session.id, {
        bytes: session.size,
        classA: session.estimatedClassAOps,
      }).catch(() => undefined);
    }
  }
  if (session.lockId) await releaseUploadLock(user.uid, session.lockId);
  await ref.delete();
  return NextResponse.json({ ok: true });
});
