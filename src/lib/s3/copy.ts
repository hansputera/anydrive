import 'server-only';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  UploadPartCopyCommand,
  type HeadObjectCommandOutput,
} from '@aws-sdk/client-s3';
import type { S3Client } from '@aws-sdk/client-s3';
import type { ProviderConfig } from '@/types/provider';
import { instrumentedSend } from '@/lib/usage/record';

const FIVE_GIB = 5 * 1024 ** 3;

export function shouldUseConditionalCopy(provider: ProviderConfig): boolean {
  return provider.type === 's3' && !provider.endpoint;
}

export function partSizeFor(size: number): number {
  const minimum = 5 * 1024 ** 2;
  const preferred = Math.max(512 * 1024 ** 2, Math.ceil(size / 10_000));
  const rounded = Math.ceil(preferred / (1024 ** 2)) * 1024 ** 2;
  return Math.min(FIVE_GIB, Math.max(minimum, rounded));
}

function copySource(provider: ProviderConfig, sourceKey: string): string {
  return `${provider.bucket}/${encodeURIComponent(sourceKey)}`;
}

async function headSource(
  uid: string,
  provider: ProviderConfig,
  client: S3Client,
  key: string,
): Promise<HeadObjectCommandOutput> {
  return instrumentedSend<HeadObjectCommandOutput>(
    uid,
    provider,
    client,
    new HeadObjectCommand({ Bucket: provider.bucket, Key: key }),
  );
}

export async function copyObject(
  uid: string,
  provider: ProviderConfig,
  client: S3Client,
  sourceKey: string,
  destKey: string,
  options: { size?: number; sourceEtag?: string | null } = {},
): Promise<void> {
  const source = copySource(provider, sourceKey);
  const size = options.size ?? (await headSource(uid, provider, client, sourceKey)).ContentLength ?? 0;
  const metadata = {
    ContentType: undefined as string | undefined,
    ContentDisposition: undefined as string | undefined,
    ContentEncoding: undefined as string | undefined,
    CacheControl: undefined as string | undefined,
    Expires: undefined as Date | undefined,
    Metadata: undefined as Record<string, string> | undefined,
  };

  if (size <= FIVE_GIB) {
    const headers: {
      Bucket: string;
      Key: string;
      CopySource: string;
      MetadataDirective: 'COPY';
      CopySourceIfMatch?: string;
    } = {
      Bucket: provider.bucket,
      Key: destKey,
      CopySource: source,
      MetadataDirective: 'COPY',
    };
    if (shouldUseConditionalCopy(provider) && options.sourceEtag) headers.CopySourceIfMatch = options.sourceEtag;
    await instrumentedSend(uid, provider, client, new CopyObjectCommand(headers));
    return;
  }

  const sourceHead = await headSource(uid, provider, client, sourceKey);
  metadata.ContentType = sourceHead.ContentType;
  metadata.ContentDisposition = sourceHead.ContentDisposition;
  metadata.ContentEncoding = sourceHead.ContentEncoding;
  metadata.CacheControl = sourceHead.CacheControl;
  metadata.Expires = sourceHead.Expires;
  metadata.Metadata = sourceHead.Metadata;

  const partSize = partSizeFor(size);
  const partCount = Math.ceil(size / partSize);
  const create = await instrumentedSend<{ UploadId?: string }>(
    uid,
    provider,
    client,
    new CreateMultipartUploadCommand({
      Bucket: provider.bucket,
      Key: destKey,
      ...metadata,
    }),
  );
  if (!create.UploadId) throw new Error('The provider did not return a multipart upload ID.');
  const parts: { PartNumber: number; ETag: string }[] = [];
  try {
    for (let index = 0; index < partCount; index += 1) {
      const start = index * partSize;
      const end = Math.min(size - 1, start + partSize - 1);
      const response = await instrumentedSend<{ CopyPartResult?: { ETag?: string } }>(
        uid,
        provider,
        client,
        new UploadPartCopyCommand({
          Bucket: provider.bucket,
          Key: destKey,
          UploadId: create.UploadId,
          PartNumber: index + 1,
          CopySource: source,
          CopySourceRange: `bytes=${start}-${end}`,
          ...(shouldUseConditionalCopy(provider) && options.sourceEtag
            ? { CopySourceIfMatch: options.sourceEtag }
            : {}),
        }),
      );
      if (!response.CopyPartResult?.ETag) throw new Error('The provider did not return an ETag for a copied part.');
      parts.push({ PartNumber: index + 1, ETag: response.CopyPartResult.ETag });
    }
    await instrumentedSend(
      uid,
      provider,
      client,
      new CompleteMultipartUploadCommand({
        Bucket: provider.bucket,
        Key: destKey,
        UploadId: create.UploadId,
        MultipartUpload: { Parts: parts },
      }),
    );
  } catch (error) {
    await instrumentedSend(
      uid,
      provider,
      client,
      new AbortMultipartUploadCommand({ Bucket: provider.bucket, Key: destKey, UploadId: create.UploadId }),
    ).catch(() => undefined);
    throw error;
  }
}

export async function deleteObject(
  uid: string,
  provider: ProviderConfig,
  client: S3Client,
  key: string,
): Promise<void> {
  await instrumentedSend(
    uid,
    provider,
    client,
    new DeleteObjectCommand({ Bucket: provider.bucket, Key: key }),
  );
}
