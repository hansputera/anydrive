import 'server-only';
import { NextResponse } from 'next/server';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { getProviderConfig } from '@/lib/firestore/providers';
import { assertActive } from '@/lib/firestore/trash';
import { createProviderClient } from '@/lib/s3/client';
import { fileNameOf } from '@/lib/s3/paths';
import { contentDisposition, safeContentType, shareSchema } from '@/lib/validation/files';

export const runtime = 'nodejs';

export const POST = protectedRoute(async (req, user) => {
  const body = shareSchema.parse(await req.json());
  const links: { name: string; providerName: string; url: string; expiresAt: string }[] = [];
  for (const file of body.files) {
    const provider = await getProviderConfig(user.uid, file.providerId);
    if (!provider || !provider.enabled) continue;
    await assertActive(user.uid, provider.id, file.key);
    const safe = safeContentType(fileNameOf(file.key));
    const client = await createProviderClient(user.uid, provider);
    const url = await getSignedUrl(
      client,
      new GetObjectCommand({
        Bucket: provider.bucket,
        Key: `${provider.prefix}${file.key}`,
        ResponseContentType: safe.type,
        ResponseContentDisposition: contentDisposition(fileNameOf(file.key), safe.inline),
      }),
      { expiresIn: body.expiresInSeconds },
    );
    links.push({
      name: fileNameOf(file.key),
      providerName: provider.name,
      url,
      expiresAt: new Date(Date.now() + body.expiresInSeconds * 1000).toISOString(),
    });
  }
  if (!links.length) throw new ApiError(404, 'NOT_FOUND', 'None of the selected files are available.');
  return NextResponse.json({ links });
});
