import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { getProviderConfig } from '@/lib/firestore/providers';
import { assertActive } from '@/lib/firestore/trash';
import { createProviderClient } from '@/lib/s3/client';
import { fileNameOf } from '@/lib/s3/paths';
import { contentDisposition } from '@/lib/validation/files';

export const runtime = 'nodejs';

async function resolveFile(uid: string, providerId: string, key: string) {
  const provider = await getProviderConfig(uid, providerId);
  if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
  await assertActive(uid, providerId, key);
  return provider;
}

export const GET = protectedRoute(async (req: NextRequest, user) => {
  const url = new URL(req.url);
  const providerId = url.searchParams.get('providerId') ?? '';
  const key = url.searchParams.get('key') ?? '';
  if (!providerId || !key) throw new ApiError(400, 'VALIDATION', 'providerId and key are required.');
  const provider = await resolveFile(user.uid, providerId, key);
  const client = await createProviderClient(user.uid, provider);
  const urlResult = await getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: provider.bucket,
      Key: `${provider.prefix}${key}`,
      ResponseContentDisposition: contentDisposition(fileNameOf(key), false),
    }),
    { expiresIn: 300 },
  );
  return new NextResponse(null, {
    status: 302,
    headers: { Location: urlResult, 'Cache-Control': 'no-store' },
  });
});
