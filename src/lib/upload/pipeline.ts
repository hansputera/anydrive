import 'server-only';
import { randomUUID } from 'node:crypto';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  PutObjectCommand,
  UploadPartCommand,
  type CreateMultipartUploadCommandOutput,
  type PutObjectCommandInput,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ApiError } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { assertActive } from '@/lib/firestore/trash';
import { getProviderConfig } from '@/lib/firestore/providers';
import { bustUserCache } from '@/lib/cache';
import { normalizeFolderPath, safeName } from '@/lib/s3/paths';
import { createProviderClient } from '@/lib/s3/client';
import { headObject } from '@/lib/s3/operations';
import { ensureUniqueKey, refreshUploadLock, releaseUploadLock } from '@/lib/upload/locks';
import { finishUpload } from '@/lib/upload/finish';
import { selectUploadProvider } from '@/lib/upload/routing';
import { releaseR2Upload, reserveR2Upload, r2AccountId } from '@/lib/usage/r2';
import { instrumentedSend, recordR2 } from '@/lib/usage/record';
import { adjustProviderStorage } from '@/lib/usage/state';
import {
  MULTIPART_MAX_PART,
  MULTIPART_MAX_PARTS,
  SINGLE_UPLOAD_LIMIT,
  UPLOAD_EXPIRY_MS,
} from '@/lib/constants';
import type { DocumentReference } from 'firebase-admin/firestore';
import type { InitUploadResponse, UploadSession } from '@/types/usage';
import {
  completeUploadSchema,
  initUploadSchema,
  partsSchema,
  uploadIdSchema,
} from '@/lib/validation/upload';
import type { z } from 'zod';

export type UploadActor = {
  shareId?: string;
  actorUid?: string;
  actorEmail?: string;
};

type StoredUpload = UploadSession & { logicalKey?: string };

function partSizeFor(size: number): { partSize: number; partCount: number } {
  const minimum = 8 * 1024 * 1024;
  const raw = Math.max(minimum, Math.ceil(size / MULTIPART_MAX_PARTS));
  const partSize = Math.min(MULTIPART_MAX_PART, Math.ceil(raw / (1024 * 1024)) * 1024 * 1024);
  return { partSize, partCount: Math.ceil(size / partSize) };
}

async function loadUpload(
  uid: string,
  uploadId: string,
  shareId?: string,
): Promise<{ ref: DocumentReference; session: StoredUpload }> {
  const ref = getAdminDb().doc(`users/${uid}/uploads/${uploadId}`);
  const doc = await ref.get();
  if (!doc.exists) throw new ApiError(404, 'NOT_FOUND', 'Upload session not found.');
  const session = doc.data() as StoredUpload;
  if (shareId && session.shareId !== shareId) {
    throw new ApiError(403, 'SHARE_UPLOAD_MISMATCH', 'This upload does not belong to the shared link.');
  }
  if (new Date(session.expiresAt).getTime() < Date.now()) {
    throw new ApiError(410, 'UPLOAD_EXPIRED', 'This upload session expired. Start the upload again.');
  }
  return { ref, session };
}

export async function createUploadSession(
  uid: string,
  raw: z.infer<typeof initUploadSchema>,
  actor: UploadActor = {},
): Promise<InitUploadResponse> {
  const path = normalizeFolderPath(raw.path);
  const name = safeName(raw.name);
  await assertActive(uid, undefined, path);
  const contentType = raw.contentType?.trim() || 'application/octet-stream';
  const mode = raw.size <= SINGLE_UPLOAD_LIMIT ? 'single' : 'multipart';
  const { partSize, partCount } = mode === 'multipart' ? partSizeFor(raw.size) : { partSize: 0, partCount: 0 };
  const estimatedClassAOps = mode === 'multipart' ? 2 + partCount : 1;
  const selection = await selectUploadProvider(uid, { sizeBytes: raw.size, estimatedClassAOps });
  if (!selection.candidates.length) {
    throw new ApiError(409, 'NO_UPLOAD_PROVIDER', selection.availability.reason ?? 'No storage provider is accepting uploads.');
  }

  const failures: { providerId: string; reason: string }[] = [];
  for (const candidate of selection.candidates.slice(0, 3)) {
    const provider = candidate.provider;
    const uploadId = randomUUID();
    let lockId: string | null = null;
    let reservationMade = false;
    try {
      const client = await createProviderClient(uid, provider);
      const unique = await ensureUniqueKey(uid, provider, client, path, name);
      if (!unique) {
        failures.push({ providerId: provider.id, reason: 'Could not find an unused file name.' });
        continue;
      }
      lockId = unique.lockId;
      if (provider.type === 'r2' && provider.endpoint && candidate.usage) {
        await reserveR2Upload(
          uid,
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
          uid,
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
        ...(actor.shareId ? { shareId: actor.shareId } : {}),
        ...(actor.actorUid ? { actorUid: actor.actorUid } : {}),
        ...(actor.actorEmail ? { actorEmail: actor.actorEmail } : {}),
        logicalKey: unique.logicalKey,
      };
      await getAdminDb().doc(`users/${uid}/uploads/${uploadId}`).set(session);
      return {
        uploadId,
        mode,
        provider: { id: provider.id, name: provider.name, type: provider.type },
        key: unique.logicalKey,
        name: unique.name,
        expiresAt,
        ...(url ? { url } : {}),
        ...(mode === 'multipart' ? { partSize, partCount } : {}),
      };
    } catch (error) {
      if (reservationMade && provider.type === 'r2' && provider.endpoint) {
        await releaseR2Upload(uid, r2AccountId(provider.endpoint), uploadId, {
          bytes: raw.size,
          classA: estimatedClassAOps,
        }).catch(() => undefined);
      }
      if (lockId) await releaseUploadLock(uid, lockId);
      failures.push({
        providerId: provider.id,
        reason: error instanceof Error ? error.message.slice(0, 200) : 'Upload initialization failed.',
      });
    }
  }

  throw new ApiError(502, 'PROVIDER_UPLOAD_INIT_FAILED', 'No eligible provider accepted the upload.', failures);
}

export async function getUploadPartUrls(
  uid: string,
  body: z.infer<typeof partsSchema>,
  shareId?: string,
): Promise<{ parts: { partNumber: number; url: string }[]; expiresAt: string }> {
  const { ref, session } = await loadUpload(uid, body.uploadId, shareId);
  if (session.mode !== 'multipart' || !session.s3UploadId) {
    throw new ApiError(400, 'VALIDATION', 'This upload is not multipart.');
  }
  const provider = await getProviderConfig(uid, session.providerId);
  if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
  const client = await createProviderClient(uid, provider);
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
  if (session.lockId) await refreshUploadLock(uid, session.lockId);
  return { parts, expiresAt };
}

export async function completeMultipartUpload(
  uid: string,
  body: z.infer<typeof completeUploadSchema>,
  shareId?: string,
) {
  const { session } = await loadUpload(uid, body.uploadId, shareId);
  if (session.mode !== 'multipart' || !session.s3UploadId) {
    throw new ApiError(400, 'VALIDATION', 'This upload is not multipart.');
  }
  const provider = await getProviderConfig(uid, session.providerId);
  if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
  const client = await createProviderClient(uid, provider);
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
  await recordR2(uid, provider, { classA: 1 + body.parts.length });
  let head = await headObject(uid, provider, client, session.key);
  if (!head) head = await headObject(uid, provider, client, session.key);
  const actualSize = head?.ContentLength ?? session.size;
  const entry = await finishUpload(uid, session, actualSize, head ? undefined : 'size unverified');
  return {
    entry: {
      ...entry,
      lastModified: head?.LastModified?.toISOString() ?? entry.lastModified,
      etag: head?.ETag?.replace(/"/g, '') ?? null,
      contentType: head?.ContentType ?? session.contentType,
    },
  };
}

export async function finalizeSingleUpload(
  uid: string,
  body: z.infer<typeof uploadIdSchema>,
  shareId?: string,
) {
  const { ref, session } = await loadUpload(uid, body.uploadId, shareId);
  if (session.mode !== 'single') throw new ApiError(400, 'VALIDATION', 'This upload is not a single PUT.');
  const provider = await getProviderConfig(uid, session.providerId);
  if (!provider) throw new ApiError(404, 'NOT_FOUND', 'Provider not found.');
  const client = await createProviderClient(uid, provider);
  let head = await headObject(uid, provider, client, session.key);
  if (!head) head = await headObject(uid, provider, client, session.key);
  const actualSize = head?.ContentLength ?? session.size;
  await recordR2(uid, provider, { classA: 1 });
  await adjustProviderStorage(uid, session.providerId, actualSize, 1);
  if (session.reserved && provider.type === 'r2' && provider.endpoint) {
    await releaseR2Upload(uid, r2AccountId(provider.endpoint), session.id, {
      bytes: session.size,
      classA: session.estimatedClassAOps,
    }).catch(() => undefined);
  }
  if (session.lockId) await releaseUploadLock(uid, session.lockId);
  await ref.delete();
  bustUserCache(uid);
  const key = session.logicalKey ?? session.key;
  return {
    entry: {
      kind: 'file' as const,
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
  };
}

export async function abortUpload(uid: string, body: z.infer<typeof uploadIdSchema>, shareId?: string) {
  const ref = getAdminDb().doc(`users/${uid}/uploads/${body.uploadId}`);
  const doc = await ref.get();
  if (!doc.exists) return { ok: true };
  const session = doc.data() as StoredUpload;
  if (shareId && session.shareId !== shareId) {
    throw new ApiError(403, 'SHARE_UPLOAD_MISMATCH', 'This upload does not belong to the shared link.');
  }
  const provider = await getProviderConfig(uid, session.providerId);
  if (provider) {
    const client = await createProviderClient(uid, provider);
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
      await releaseR2Upload(uid, r2AccountId(provider.endpoint), session.id, {
        bytes: session.size,
        classA: session.estimatedClassAOps,
      }).catch(() => undefined);
    }
  }
  if (session.lockId) await releaseUploadLock(uid, session.lockId);
  await ref.delete();
  return { ok: true };
}
