import 'server-only';
import { NextResponse } from 'next/server';
import { GetObjectCommand, type GetObjectCommandOutput } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { ApiError } from '@/lib/auth/api';
import { getProviderConfig } from '@/lib/firestore/providers';
import { assertActive } from '@/lib/firestore/trash';
import { createProviderClient } from '@/lib/s3/client';
import { headObject } from '@/lib/s3/operations';
import { fileNameOf } from '@/lib/s3/paths';
import { contentDisposition, safeContentType } from '@/lib/validation/files';
import { instrumentedSend } from '@/lib/usage/record';

export type ImageVariant = 'thumb' | 'preview';

const IMAGE_VARIANTS: Record<ImageVariant, { width: number; quality: number }> = {
  thumb: { width: 480, quality: 70 },
  preview: { width: 1920, quality: 75 },
};
const OPTIMIZABLE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp']);
const MAX_OPTIMIZE_BYTES = 25 * 1024 * 1024;
const MAX_INPUT_PIXELS = 50_000_000;

function bodyToWebStream(body: unknown): ReadableStream<Uint8Array> {
  if (
    body &&
    typeof body === 'object' &&
    'transformToWebStream' in body &&
    typeof body.transformToWebStream === 'function'
  ) {
    return body.transformToWebStream() as ReadableStream<Uint8Array>;
  }
  if (body instanceof Readable) return Readable.toWeb(body) as ReadableStream<Uint8Array>;
  throw new Error('Unexpected object body type.');
}

async function bodyToBuffer(body: unknown): Promise<Buffer> {
  if (
    body &&
    typeof body === 'object' &&
    'transformToByteArray' in body &&
    typeof body.transformToByteArray === 'function'
  ) {
    return Buffer.from((await body.transformToByteArray()) as Uint8Array);
  }
  if (body instanceof Readable) {
    const chunks: Buffer[] = [];
    for await (const chunk of body) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
    }
    return Buffer.concat(chunks);
  }
  throw new Error('Unexpected object body type.');
}

function withWebpExtension(name: string): string {
  const index = name.lastIndexOf('.');
  return `${index > 0 ? name.slice(0, index) : name}.webp`;
}

export async function presignedDownloadUrl(
  uid: string,
  providerId: string,
  key: string,
  expiresIn = 300,
): Promise<string> {
  const provider = await getProviderConfig(uid, providerId);
  if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
  await assertActive(uid, provider.id, key);
  const client = await createProviderClient(uid, provider);
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: provider.bucket,
      Key: `${provider.prefix}${key}`,
      ResponseContentDisposition: contentDisposition(fileNameOf(key), false),
    }),
    { expiresIn },
  );
}

export async function serveFileContent(
  uid: string,
  providerId: string,
  key: string,
  range?: string,
  variant?: ImageVariant,
): Promise<NextResponse> {
  const provider = await getProviderConfig(uid, providerId);
  if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
  await assertActive(uid, provider.id, key);
  const client = await createProviderClient(uid, provider);
  const objectKey = `${provider.prefix}${key}`;
  const head = await headObject(uid, provider, client, objectKey);
  if (!head) throw new ApiError(404, 'NOT_FOUND', 'The file no longer exists.');

  const name = fileNameOf(key);
  const safe = safeContentType(name);
  const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const sourceTooLarge = head.ContentLength !== undefined && head.ContentLength > MAX_OPTIMIZE_BYTES;
  const useVariant = Boolean(
    variant &&
      !range &&
      !sourceTooLarge &&
      safe.type.startsWith('image/') &&
      OPTIMIZABLE_EXTENSIONS.has(extension),
  );

  const response = await instrumentedSend<GetObjectCommandOutput>(
    uid,
    provider,
    client,
    new GetObjectCommand({
      Bucket: provider.bucket,
      Key: objectKey,
      Range: useVariant ? undefined : range,
    }),
  );
  if (!response.Body) throw new ApiError(502, 'PROVIDER_ERROR', 'The provider returned an empty file body.');

  if (useVariant && variant) {
    const source = await bodyToBuffer(response.Body);
    let output = source;
    let optimized = false;
    try {
      const candidate = await sharp(source, {
        animated: true,
        failOn: 'none',
        limitInputPixels: MAX_INPUT_PIXELS,
      })
        .rotate()
        .resize({
          width: IMAGE_VARIANTS[variant].width,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: IMAGE_VARIANTS[variant].quality, effort: 4 })
        .toBuffer();
      if (candidate.length < source.length) {
        output = candidate;
        optimized = true;
      }
    } catch {
      // Keep the original bytes when optimization cannot read this image.
    }

    const headers = new Headers({
      'Content-Type': optimized ? 'image/webp' : safe.type,
      'Content-Disposition': contentDisposition(optimized ? withWebpExtension(name) : name, true),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, max-age=600',
      'Content-Length': String(output.length),
    });
    if (response.LastModified) headers.set('Last-Modified', response.LastModified.toUTCString());
    if (!optimized && response.ETag) headers.set('ETag', response.ETag);
    return new NextResponse(new Uint8Array(output), { status: 200, headers });
  }

  const headers = new Headers({
    'Content-Type': safe.type,
    'Content-Disposition': contentDisposition(name, safe.inline),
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
}
