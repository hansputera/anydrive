import { NextResponse, after } from 'next/server';
import { ListObjectsV2Command, type ListObjectsV2CommandOutput } from '@aws-sdk/client-s3';
import { ApiError, assertCanManageProviders, protectedRoute } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import { getProviderConfig, getProviderState, publicProvider } from '@/lib/firestore/providers';
import { encryptSecret, EncryptionUnavailableError } from '@/lib/security/encryption';
import { normalizeProviderInput, updateProviderSchema } from '@/lib/validation/provider';
import { createProviderClient } from '@/lib/s3/client';
import { normalizeProviderError } from '@/lib/s3/errors';
import { instrumentedSend } from '@/lib/usage/record';
import { measureStorage } from '@/lib/s3/measure';
import { buildProvidersResponse } from '@/lib/usage/summary';
import { bustUserCache } from '@/lib/cache';
import { hasPendingUpload, deleteProviderUploadState } from '@/lib/upload/pending';
import { resetProviderState } from '@/lib/usage/state';
import { r2AccountId, releaseR2Upload } from '@/lib/usage/r2';
import type { ProviderConfig } from '@/types/provider';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

async function deleteDocs(refs: FirebaseFirestore.DocumentReference[]): Promise<void> {
  for (let index = 0; index < refs.length; index += 400) {
    const batch = getAdminDb().batch();
    for (const ref of refs.slice(index, index + 400)) batch.delete(ref);
    await batch.commit();
  }
}

async function testConnection(uid: string, provider: ProviderConfig): Promise<void> {
  const client = await createProviderClient(uid, provider);
  try {
    await instrumentedSend<ListObjectsV2CommandOutput>(
      uid,
      provider,
      client,
      new ListObjectsV2Command({ Bucket: provider.bucket, Prefix: provider.prefix, MaxKeys: 1 }),
    );
  } catch (error) {
    const normalized = normalizeProviderError(error);
    throw new ApiError(400, 'PROVIDER_TEST_FAILED', normalized.message, { providerCode: normalized.code });
  }
}

async function cleanupIdentity(uid: string, providerId: string): Promise<void> {
  const db = getAdminDb();
  const [stars, trashFiles] = await Promise.all([
    db.collection(`users/${uid}/stars`).where('kind', '==', 'file').get(),
    db.collection(`users/${uid}/trash`).where('kind', '==', 'file').get(),
  ]);
  await deleteDocs([
    ...stars.docs.filter((doc) => doc.data().providerId === providerId).map((doc) => doc.ref),
    ...trashFiles.docs.filter((doc) => doc.data().providerId === providerId).map((doc) => doc.ref),
  ]);
  await deleteProviderUploadState(uid, providerId);
  await resetProviderState(uid, providerId);
}

async function assertIdentityUnlocked(uid: string, providerId: string): Promise<void> {
  const db = getAdminDb();
  const [folderTrash, fileTrash, pending] = await Promise.all([
    db.collection(`users/${uid}/trash`).where('kind', '==', 'folder').limit(1).get(),
    db.collection(`users/${uid}/trash`).where('kind', '==', 'file').get(),
    hasPendingUpload(uid, { providerId }),
  ]);
  if (!folderTrash.empty || fileTrash.docs.some((doc) => doc.data().providerId === providerId)) {
    throw new ApiError(
      409,
      'PROVIDER_IDENTITY_LOCKED_BY_TRASH',
      'Empty the trash before changing the provider’s endpoint, bucket, or prefix.',
    );
  }
  if (pending) {
    throw new ApiError(409, 'PROVIDER_IDENTITY_LOCKED_BY_UPLOADS', 'Wait for uploads to finish before changing this provider’s identity.');
  }
}

export const GET = protectedRoute<{ id: string }>(async (_req, user, context) => {
  const { id } = await context.params;
  const response = await buildProvidersResponse(user.uid);
  const provider = response.providers.find((item) => item.id === id);
  if (!provider) throw new ApiError(404, 'NOT_FOUND', 'Provider not found.');
  return NextResponse.json({ provider });
});

export const PATCH = protectedRoute<{ id: string }>(async (req, user, context) => {
  assertCanManageProviders(user);
  const { id } = await context.params;
  const existing = await getProviderConfig(user.uid, id);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Provider not found.');
  const raw = updateProviderSchema.parse(await req.json());
  const credentialsChanged = Boolean(raw.accessKeyId || raw.secretAccessKey);
  const merged = {
    name: raw.name ?? existing.name,
    type: raw.type ?? existing.type,
    endpoint: raw.endpoint !== undefined ? raw.endpoint : existing.endpoint,
    region: raw.region ?? existing.region,
    bucket: raw.bucket ?? existing.bucket,
    prefix: raw.prefix !== undefined ? raw.prefix : existing.prefix,
    forcePathStyle: raw.forcePathStyle ?? existing.forcePathStyle,
    enabled: raw.enabled ?? existing.enabled,
    accessKeyId: raw.accessKeyId ?? existing.accessKeyId,
    secretAccessKey: raw.secretAccessKey ?? undefined,
  };
  const input = await normalizeProviderInput(merged, { requireCredentials: false });
  const identityChanged =
    input.endpoint !== existing.endpoint || input.bucket !== existing.bucket || input.prefix !== existing.prefix;
  if (identityChanged || credentialsChanged) await assertIdentityUnlocked(user.uid, id);

  let secretCipher = existing.secretCipher;
  if (raw.secretAccessKey) {
    try {
      secretCipher = encryptSecret(user.uid, id, raw.secretAccessKey);
    } catch (error) {
      if (error instanceof EncryptionUnavailableError) {
        throw new ApiError(500, 'PROVIDER_ENCRYPTION_UNAVAILABLE', error.message);
      }
      throw error;
    }
  }
  const updated: ProviderConfig = {
    id: existing.id,
    name: input.name,
    type: input.type,
    endpoint: input.endpoint,
    region: input.region,
    bucket: input.bucket,
    prefix: input.prefix,
    forcePathStyle: input.forcePathStyle,
    enabled: input.enabled,
    priority: existing.priority,
    accessKeyId: input.accessKeyId ?? existing.accessKeyId,
    secretCipher,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
  };
  if (updated.enabled && (identityChanged || credentialsChanged)) await testConnection(user.uid, updated);
  if (identityChanged) await cleanupIdentity(user.uid, id);
  await getAdminDb().doc(`users/${user.uid}/providers/${id}`).set(updated);
  bustUserCache(user.uid);
  if (identityChanged && updated.enabled) {
    after(async () => {
      try {
        await measureStorage(user.uid, id);
      } catch (error) {
        console.error('[measure]', error instanceof Error ? error.message : 'failed');
      }
    });
  }
  const response = await buildProvidersResponse(user.uid);
  return NextResponse.json({
    provider:
      response.providers.find((provider) => provider.id === id) ??
      publicProvider(updated, await getProviderState(user.uid, id), {
        uploadEligible: false,
        uploadBlockedReason: identityChanged ? 'Storage is being measured.' : null,
        r2Status: null,
      }),
  });
});

export const DELETE = protectedRoute<{ id: string }>(async (_req, user, context) => {
  assertCanManageProviders(user);
  const { id } = await context.params;
  const provider = await getProviderConfig(user.uid, id);
  if (!provider) throw new ApiError(404, 'NOT_FOUND', 'Provider not found.');
  const db = getAdminDb();
  const uploads = await db.collection(`users/${user.uid}/uploads`).get();
  for (const doc of uploads.docs) {
    if (doc.data().providerId !== id) continue;
    const data = doc.data();
    if (data.reserved && provider.type === 'r2' && provider.endpoint) {
      await releaseR2Upload(user.uid, r2AccountId(provider.endpoint), doc.id, {
        bytes: typeof data.size === 'number' ? data.size : 0,
        classA: typeof data.estimatedClassAOps === 'number' ? data.estimatedClassAOps : 0,
      }).catch(() => undefined);
    }
  }
  await deleteProviderUploadState(user.uid, id);
  const [stars, trashFiles, folderTrash] = await Promise.all([
    db.collection(`users/${user.uid}/stars`).where('kind', '==', 'file').get(),
    db.collection(`users/${user.uid}/trash`).where('kind', '==', 'file').get(),
    db.collection(`users/${user.uid}/trash`).where('kind', '==', 'folder').get(),
  ]);
  const deletes = [
    ...stars.docs.filter((doc) => doc.data().providerId === id).map((doc) => doc.ref),
    ...trashFiles.docs.filter((doc) => doc.data().providerId === id).map((doc) => doc.ref),
  ];
  await deleteDocs(deletes);
  const batch = db.batch();
  for (const doc of folderTrash.docs) {
    const data = doc.data();
    const providerIds = Array.isArray(data.providerIds) ? (data.providerIds as string[]) : [];
    if (!providerIds.includes(id)) continue;
    const providerNames = Array.isArray(data.providerNames) ? (data.providerNames as string[]) : [];
    const index = providerIds.indexOf(id);
    const nextIds = providerIds.filter((providerId) => providerId !== id);
    if (!nextIds.length) {
      batch.delete(doc.ref);
    } else {
      batch.update(doc.ref, {
        providerIds: nextIds,
        providerNames: providerNames.filter((_, nameIndex) => nameIndex !== index),
      });
    }
  }
  batch.delete(db.doc(`users/${user.uid}/providers/${id}`));
  batch.delete(db.doc(`users/${user.uid}/providerState/${id}`));
  await batch.commit();
  bustUserCache(user.uid);
  return NextResponse.json({ ok: true, providerId: id });
});
