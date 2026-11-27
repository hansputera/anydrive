import 'server-only';
import {
  DeleteObjectsCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  type HeadObjectCommandOutput,
  type ListObjectsV2CommandOutput,
} from '@aws-sdk/client-s3';
import type { S3Client } from '@aws-sdk/client-s3';
import type { ProviderConfig } from '@/types/provider';
import { createProviderClient } from '@/lib/s3/client';
import { instrumentedSend } from '@/lib/usage/record';
import { normalizeProviderError } from '@/lib/s3/errors';

export async function headObject(
  uid: string,
  provider: ProviderConfig,
  client: S3Client,
  key: string,
): Promise<HeadObjectCommandOutput | null> {
  try {
    return await instrumentedSend<HeadObjectCommandOutput>(
      uid,
      provider,
      client,
      new HeadObjectCommand({ Bucket: provider.bucket, Key: key }),
    );
  } catch (error) {
    const normalized = normalizeProviderError(error);
    if (normalized.code === 'NOT_FOUND') return null;
    throw error;
  }
}

export async function listAllObjects(
  uid: string,
  provider: ProviderConfig,
  prefix: string,
  maxObjects = 10_000,
): Promise<{ items: { key: string; size: number }[]; truncated: boolean }> {
  const client = await createProviderClient(uid, provider);
  const items: { key: string; size: number }[] = [];
  let token: string | undefined;
  do {
    const response = await instrumentedSend<ListObjectsV2CommandOutput>(
      uid,
      provider,
      client,
      new ListObjectsV2Command({
        Bucket: provider.bucket,
        Prefix: prefix,
        MaxKeys: Math.min(1000, maxObjects - items.length),
        ContinuationToken: token,
      }),
    );
    for (const item of response.Contents ?? []) {
      if (!item.Key) continue;
      items.push({ key: item.Key, size: item.Size ?? 0 });
      if (items.length >= maxObjects) return { items, truncated: true };
    }
    token = response.NextContinuationToken;
  } while (token);
  return { items, truncated: false };
}

export async function deleteKeys(
  uid: string,
  provider: ProviderConfig,
  client: S3Client,
  keys: string[],
): Promise<void> {
  for (let index = 0; index < keys.length; index += 1000) {
    const batch = keys.slice(index, index + 1000);
    if (!batch.length) continue;
    await instrumentedSend(
      uid,
      provider,
      client,
      new DeleteObjectsCommand({
        Bucket: provider.bucket,
        Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
      }),
    );
  }
}

export async function listPrefixExists(
  uid: string,
  provider: ProviderConfig,
  prefix: string,
): Promise<boolean> {
  const client = await createProviderClient(uid, provider);
  const response = await instrumentedSend<ListObjectsV2CommandOutput>(
    uid,
    provider,
    client,
    new ListObjectsV2Command({ Bucket: provider.bucket, Prefix: prefix, MaxKeys: 1 }),
  );
  return (response.KeyCount ?? 0) > 0;
}

export async function countPrefix(
  uid: string,
  provider: ProviderConfig,
  prefix: string,
  cap = 1_001,
): Promise<{ count: number; truncated: boolean }> {
  const client = await createProviderClient(uid, provider);
  let count = 0;
  let token: string | undefined;
  do {
    const response = await instrumentedSend<ListObjectsV2CommandOutput>(
      uid,
      provider,
      client,
      new ListObjectsV2Command({
        Bucket: provider.bucket,
        Prefix: prefix,
        MaxKeys: 1000,
        ContinuationToken: token,
      }),
    );
    count += response.KeyCount ?? 0;
    if (count >= cap) return { count, truncated: true };
    token = response.NextContinuationToken;
  } while (token);
  return { count, truncated: false };
}
