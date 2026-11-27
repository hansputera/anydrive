import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { GetObjectCommand, type GetObjectCommandOutput } from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { getProviderConfig } from '@/lib/firestore/providers';
import { assertActive } from '@/lib/firestore/trash';
import { createProviderClient } from '@/lib/s3/client';
import { headObject } from '@/lib/s3/operations';
import { fileNameOf } from '@/lib/s3/paths';
import { contentDisposition, safeContentType } from '@/lib/validation/files';
import { instrumentedSend } from '@/lib/usage/record';

export const runtime = 'nodejs';

function bodyToWebStream(body: unknown): ReadableStream<Uint8Array> {
  if (body && typeof body === 'object' && 'transformToWebStream' in body && typeof body.transformToWebStream === 'function') {
    return body.transformToWebStream() as ReadableStream<Uint8Array>;
  }
  if (body instanceof Readable) return Readable.toWeb(body) as ReadableStream<Uint8Array>;
  throw new Error('Unexpected object body type.');
}

export const GET = protectedRoute(async (req: NextRequest, user) => {
  const url = new URL(req.url);
  const providerId = url.searchParams.get('providerId') ?? '';
  const key = url.searchParams.get('key') ?? '';
  if (!providerId || !key) throw new ApiError(400, 'VALIDATION', 'providerId and key are required.');
  const provider = await getProviderConfig(user.uid, providerId);
  if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
  await assertActive(user.uid, provider.id, key);
  const client = await createProviderClient(user.uid, provider);
  const range = req.headers.get('range') ?? undefined;
  const head = await headObject(user.uid, provider, client, `${provider.prefix}${key}`);
  if (!head) throw new ApiError(404, 'NOT_FOUND', 'The file no longer exists.');
  const response = await instrumentedSend<GetObjectCommandOutput>(
    user.uid,
    provider,
    client,
    new GetObjectCommand({
      Bucket: provider.bucket,
      Key: `${provider.prefix}${key}`,
      Range: range,
    }),
  );
  if (!response.Body) throw new ApiError(502, 'PROVIDER_ERROR', 'The provider returned an empty file body.');
  const safe = safeContentType(fileNameOf(key));
  const headers = new Headers({
    'Content-Type': safe.type,
    'Content-Disposition': contentDisposition(fileNameOf(key), safe.inline),
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': 'private, max-age=60',
    'Accept-Ranges': 'bytes',
  });
  if (response.ContentLength !== undefined) headers.set('Content-Length', String(response.ContentLength));
  if (response.ContentRange) headers.set('Content-Range', response.ContentRange);
  if (response.ETag) headers.set('ETag', response.ETag);
  if (response.LastModified) headers.set('Last-Modified', response.LastModified.toUTCString());
  return new NextResponse(bodyToWebStream(response.Body), {
    status: response.ContentRange ? 206 : 200,
    headers,
  });
});
