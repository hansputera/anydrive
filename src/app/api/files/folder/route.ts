import 'server-only';
import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { listProviderConfigs } from '@/lib/firestore/providers';
import { createProviderClient } from '@/lib/s3/client';
import { joinPath, normalizeFolderPath, providerKey, safeName } from '@/lib/s3/paths';
import { listPrefixExists } from '@/lib/s3/operations';
import { selectUploadProvider } from '@/lib/upload/routing';
import { reserveR2Upload, releaseR2Upload, r2AccountId } from '@/lib/usage/r2';
import { adjustProviderStorage } from '@/lib/usage/state';
import { instrumentedSend } from '@/lib/usage/record';
import { bustUserCache } from '@/lib/cache';
import { pathNameSchema } from '@/lib/validation/files';
import { assertActive } from '@/lib/firestore/trash';

export const runtime = 'nodejs';

export const POST = protectedRoute(async (req, user) => {
  const raw = pathNameSchema.parse(await req.json());
  const path = normalizeFolderPath(raw.path);
  const name = safeName(raw.name);
  const target = joinPath(path, name);
  const folderPath = `${target}/`;
  await assertActive(user.uid, undefined, path);
  await assertActive(user.uid, undefined, folderPath);
  const providers = await listProviderConfigs(user.uid, false);
  if (!providers.length) throw new ApiError(409, 'NO_UPLOAD_PROVIDER', 'Connect a storage provider first.');

  const existing = await Promise.all(
    providers.map(async (provider) => {
      try {
        return await listPrefixExists(user.uid, provider, providerKey(provider.prefix, folderPath));
      } catch {
        return false;
      }
    }),
  );
  if (existing.some(Boolean)) throw new ApiError(409, 'PATH_EXISTS', 'A folder or file already has that name.');

  const selection = await selectUploadProvider(user.uid, { sizeBytes: 0, estimatedClassAOps: 1 });
  if (!selection.candidates.length) {
    throw new ApiError(409, 'NO_UPLOAD_PROVIDER', selection.availability.reason ?? 'No provider is accepting uploads.');
  }

  let lastError: unknown = null;
  for (const candidate of selection.candidates.slice(0, 3)) {
    const provider = candidate.provider;
    const key = providerKey(provider.prefix, folderPath);
    const reservationId = `folder-${randomUUID()}`;
    try {
      if (provider.type === 'r2' && provider.endpoint && candidate.usage) {
        await reserveR2Upload(
          user.uid,
          r2AccountId(provider.endpoint),
          candidate.accountProviders,
          candidate.usage,
          reservationId,
          { sizeBytes: 0, estimatedClassAOps: 1 },
        );
      }
      const client = await createProviderClient(user.uid, provider);
      await instrumentedSend(
        user.uid,
        provider,
        client,
        new PutObjectCommand({
          Bucket: provider.bucket,
          Key: key,
          Body: '',
          ContentType: 'application/x-directory',
        }),
      );
      await adjustProviderStorage(user.uid, provider.id, 0, 1);
      if (provider.type === 'r2' && provider.endpoint) {
        await releaseR2Upload(user.uid, r2AccountId(provider.endpoint), reservationId, { bytes: 0, classA: 1 });
      }
      bustUserCache(user.uid);
      return NextResponse.json({
        folder: {
          kind: 'folder',
          id: `folder:${folderPath}`,
          name,
          path: folderPath,
          parent: path,
          providerIds: [provider.id],
          providerNames: [provider.name],
          providerTypes: [provider.type],
          lastModified: new Date().toISOString(),
        },
      });
    } catch (error) {
      lastError = error;
      if (provider.type === 'r2' && provider.endpoint) {
        await releaseR2Upload(user.uid, r2AccountId(provider.endpoint), reservationId, { bytes: 0, classA: 1 }).catch(
          () => undefined,
        );
      }
    }
  }
  throw new ApiError(502, 'PROVIDER_UPLOAD_INIT_FAILED', 'The folder could not be created on an eligible provider.', {
    reason: lastError instanceof Error ? lastError.message : 'Unknown provider error',
  });
});
