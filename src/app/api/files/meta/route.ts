import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { getProviderConfig } from '@/lib/firestore/providers';
import { assertActive } from '@/lib/firestore/trash';
import { createProviderClient } from '@/lib/s3/client';
import { headObject } from '@/lib/s3/operations';

export const runtime = 'nodejs';

export const GET = protectedRoute(async (req: NextRequest, user) => {
  const url = new URL(req.url);
  const providerId = url.searchParams.get('providerId') ?? '';
  const key = url.searchParams.get('key') ?? '';
  if (!providerId || !key) throw new ApiError(400, 'VALIDATION', 'providerId and key are required.');
  const provider = await getProviderConfig(user.uid, providerId);
  if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
  await assertActive(user.uid, provider.id, key);
  const client = await createProviderClient(user.uid, provider);
  const head = await headObject(user.uid, provider, client, `${provider.prefix}${key}`);
  if (!head) throw new ApiError(404, 'NOT_FOUND', 'The file no longer exists.');
  return NextResponse.json({
    size: head.ContentLength ?? 0,
    contentType: head.ContentType ?? null,
    etag: head.ETag?.replace(/"/g, '') ?? null,
    lastModified: head.LastModified?.toISOString() ?? '',
    storageClass: head.StorageClass ?? null,
    metadata: head.Metadata ?? {},
  });
});
