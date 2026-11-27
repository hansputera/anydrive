import 'server-only';
import { NextResponse } from 'next/server';
import { CompleteMultipartUploadCommand } from '@aws-sdk/client-s3';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { getProviderConfig } from '@/lib/firestore/providers';
import { createProviderClient } from '@/lib/s3/client';
import { recordR2 } from '@/lib/usage/record';
import { headObject } from '@/lib/s3/operations';
import { completeUploadSchema } from '@/lib/validation/upload';
import { finishUpload } from '@/lib/upload/finish';
import type { UploadSession } from '@/types/usage';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const POST = protectedRoute(async (req, user) => {
  const body = completeUploadSchema.parse(await req.json());
  const ref = getAdminDb().doc(`users/${user.uid}/uploads/${body.uploadId}`);
  const doc = await ref.get();
  if (!doc.exists) throw new ApiError(404, 'NOT_FOUND', 'Upload session not found.');
  const session = doc.data() as UploadSession & { logicalKey?: string };
  if (session.mode !== 'multipart' || !session.s3UploadId) {
    throw new ApiError(400, 'VALIDATION', 'This upload is not multipart.');
  }
  if (new Date(session.expiresAt).getTime() < Date.now()) {
    throw new ApiError(410, 'UPLOAD_EXPIRED', 'This upload session expired. Start the upload again.');
  }
  const provider = await getProviderConfig(user.uid, session.providerId);
  if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
  const client = await createProviderClient(user.uid, provider);
  await client.send(
    new CompleteMultipartUploadCommand({
      Bucket: provider.bucket,
      Key: session.key,
      UploadId: session.s3UploadId,
      MultipartUpload: {
        Parts: body.parts.map((part) => ({ PartNumber: part.partNumber, ETag: part.etag })),
      },
    }),
  );
  await recordR2(user.uid, provider, { classA: 1 + body.parts.length });
  let head = await headObject(user.uid, provider, client, session.key);
  if (!head) head = await headObject(user.uid, provider, client, session.key);
  const actualSize = head?.ContentLength ?? session.size;
  const entry = await finishUpload(user.uid, session, actualSize, head ? undefined : 'size unverified');
  return NextResponse.json({ entry });
});
