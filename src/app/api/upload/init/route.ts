import 'server-only';
import { NextResponse } from 'next/server';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { assertActive } from '@/lib/firestore/trash';
import { normalizeFolderPath, safeName } from '@/lib/s3/paths';
import { selectUploadProvider } from '@/lib/upload/routing';
import { ensureUniqueKey, releaseUploadLock } from '@/lib/upload/locks';
import { createProviderClient } from '@/lib/s3/client';
import { initUploadSchema } from '@/lib/validation/upload';
import { reserveR2Upload, releaseR2Upload, r2AccountId } from '@/lib/usage/r2';
import { instrumentedSend } from '@/lib/usage/record';
import { SINGLE_UPLOAD_LIMIT, MULTIPART_MAX_PART, MULTIPART_MAX_PARTS, UPLOAD_EXPIRY_MS } from '@/lib/constants';
import { CreateMultipartUploadCommand, PutObjectCommand, type CreateMultipartUploadCommandOutput, type PutObjectCommandInput } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { UploadSession } from '@/types/usage';

export const runtime = 'nodejs';
export const maxDuration = 60;

function partSizeFor(size: number): { partSize: number; partCount: number } {
  const minimum = 8 * 1024 * 1024;
  const raw = Math.max(minimum, Math.ceil(size / MULTIPART_MAX_PARTS));
  const partSize = Math.min(MULTIPART_MAX_PART, Math.ceil(raw / (1024 * 1024)) * 1024 * 1024);
  return { partSize, partCount: Math.ceil(size / partSize) };
}

export const POST = protectedRoute(async (req, user) => {
  const raw = initUploadSchema.parse(await req.json());
  const path = normalizeFolderPath(raw.path);
  const name = safeName(raw.name);
  await assertActive(user.uid, undefined, path);
  const contentType = raw.contentType?.trim() || 'application/octet-stream';
  const mode = raw.size <= SINGLE_UPLOAD_LIMIT ? 'single' : 'multipart';
  const { partSize, partCount } = mode === 'multipart' ? partSizeFor(raw.size) : { partSize: 0, partCount: 0 };
  const estimatedClassAOps = mode === 'multipart' ? 2 + partCount : 1;
  const selection = await selectUploadProvider(user.uid, { sizeBytes: raw.size, estimatedClassAOps });
  if (!selection.candidates.length) {
    throw new ApiError(409, 'NO_UPLOAD_PROVIDER', selection.availability.reason ?? 'No storage provider is accepting uploads.');
  }

  const failures: { providerId: string; reason: string }[] = [];
  for (const candidate of selection.candidates.slice(0, 3)) {
    const provider = candidate.provider;
    const uploadId = crypto.randomUUID();
    let lockId: string | null = null;
    let reservationMade = false;
    try {
      const client = await createProviderClient(user.uid, provider);
      const unique = await ensureUniqueKey(user.uid, provider, client, path, name);
      if (!unique) {
        failures.push({ providerId: provider.id, reason: 'Could not find an unused file name.' });
        continue;
      }
      lockId = unique.lockId;
      if (provider.type === 'r2' && provider.endpoint && candidate.usage) {
        await reserveR2Upload(
          user.uid,
          r2AccountId(provider.endpoint),
          candidate.accountProviders,
          candidate.usage,
          uploadId,
          { sizeBytes: raw.size, estimatedClassAOps },
        );
        reservationMade = true;
      }

      let url: string | undefined;
      let s3UploadId: string | null = null;
      if (mode === 'multipart') {
        const created = await instrumentedSend<CreateMultipartUploadCommandOutput>(
          user.uid,
          provider,
          client,
          new CreateMultipartUploadCommand({ Bucket: provider.bucket, Key: unique.s3Key, ContentType: contentType }),
        );
        s3UploadId = created.UploadId ?? null;
        if (!s3UploadId) throw new Error('The provider did not return an upload ID.');
      } else {
        const input: PutObjectCommandInput = {
          Bucket: provider.bucket,
          Key: unique.s3Key,
          ContentType: contentType,
        };
        url = await getSignedUrl(client, new PutObjectCommand(input), { expiresIn: 3600 });
      }

      const expiresAt = new Date(Date.now() + UPLOAD_EXPIRY_MS).toISOString();
      const session: UploadSession = {
        id: uploadId,
        providerId: provider.id,
        key: unique.s3Key,
        lockId,
        s3UploadId,
        mode,
        size: raw.size,
        contentType,
        estimatedClassAOps,
        reserved: reservationMade,
        expiresAt,
        updatedAt: new Date().toISOString(),
        ...(mode === 'multipart' ? { partSize, partCount } : {}),
      };
      await getAdminDb()
        .doc(`users/${user.uid}/uploads/${uploadId}`)
        .set({ ...session, logicalKey: unique.logicalKey });
      return NextResponse.json({
        uploadId,
        mode,
        provider: { id: provider.id, name: provider.name, type: provider.type },
        key: unique.logicalKey,
        name: unique.name,
        expiresAt,
        ...(url ? { url } : {}),
        ...(mode === 'multipart' ? { partSize, partCount } : {}),
      });
    } catch (error) {
      if (reservationMade && provider.type === 'r2' && provider.endpoint) {
        await releaseR2Upload(user.uid, r2AccountId(provider.endpoint), uploadId, {
          bytes: raw.size,
          classA: estimatedClassAOps,
        }).catch(() => undefined);
      }
      if (lockId) await releaseUploadLock(user.uid, lockId);
      failures.push({
        providerId: provider.id,
        reason: error instanceof Error ? error.message.slice(0, 200) : 'Upload initialization failed.',
      });
    }
  }

  throw new ApiError(502, 'PROVIDER_UPLOAD_INIT_FAILED', 'No eligible provider accepted the upload.', failures);
});
