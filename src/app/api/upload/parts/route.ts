import 'server-only';
import { NextResponse } from 'next/server';
import { UploadPartCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { getProviderConfig } from '@/lib/firestore/providers';
import { createProviderClient } from '@/lib/s3/client';
import { refreshUploadLock } from '@/lib/upload/locks';
import { partsSchema } from '@/lib/validation/upload';
import { UPLOAD_EXPIRY_MS } from '@/lib/constants';
import type { UploadSession } from '@/types/usage';

export const runtime = 'nodejs';

type StoredUpload = UploadSession & { logicalKey: string };

export const POST = protectedRoute(async (req, user) => {
  const body = partsSchema.parse(await req.json());
  const ref = getAdminDb().doc(`users/${user.uid}/uploads/${body.uploadId}`);
  const doc = await ref.get();
  if (!doc.exists) throw new ApiError(404, 'NOT_FOUND', 'Upload session not found.');
  const session = doc.data() as StoredUpload;
  if (session.mode !== 'multipart' || !session.s3UploadId) {
    throw new ApiError(400, 'VALIDATION', 'This upload is not multipart.');
  }
  if (new Date(session.expiresAt).getTime() < Date.now()) {
    throw new ApiError(410, 'UPLOAD_EXPIRED', 'This upload session expired. Start the upload again.');
  }
  const provider = await getProviderConfig(user.uid, session.providerId);
  if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
  const client = await createProviderClient(user.uid, provider);
  const numbers = [...new Set(body.partNumbers)].sort((a, b) => a - b);
  const parts = await Promise.all(
    numbers.map(async (partNumber) => ({
      partNumber,
      url: await getSignedUrl(
        client,
        new UploadPartCommand({
          Bucket: provider.bucket,
          Key: session.key,
          UploadId: session.s3UploadId!,
          PartNumber: partNumber,
        }),
        { expiresIn: 3600 },
      ),
    })),
  );
  const expiresAt = new Date(Date.now() + UPLOAD_EXPIRY_MS).toISOString();
  await ref.set({ expiresAt, updatedAt: new Date().toISOString() }, { merge: true });
  if (session.lockId) await refreshUploadLock(user.uid, session.lockId);
  return NextResponse.json({ parts, expiresAt });
});
