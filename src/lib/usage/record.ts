import 'server-only';
import type { S3Client } from '@aws-sdk/client-s3';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase/admin';
import type { ProviderConfig } from '@/types/provider';
import { monthKey, r2AccountHost, r2AccountId, usageDocId } from '@/lib/usage/r2';

export async function recordR2(
  uid: string,
  provider: ProviderConfig,
  counts: { classA?: number; classB?: number },
): Promise<void> {
  if (provider.type !== 'r2' || !provider.endpoint) return;
  const classA = counts.classA ?? 0;
  const classB = counts.classB ?? 0;
  if (!classA && !classB) return;
  const accountId = r2AccountId(provider.endpoint);
  const doc = getAdminDb().doc(`users/${uid}/r2Usage/${usageDocId(accountId)}`);
  try {
    await doc.set(
      {
        accountId,
        accountHost: r2AccountHost(provider.endpoint),
        month: monthKey(),
        classA: FieldValue.increment(classA),
        classB: FieldValue.increment(classB),
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
  } catch (error) {
    console.error('[r2-usage]', error instanceof Error ? error.message : 'increment failed');
  }
}

export function classifyCommand(name: string): { classA?: number; classB?: number } {
  if (name.includes('UploadPartCopy') || name.includes('ListParts') || name.includes('ListMultipartUploads')) {
    return { classA: 1 };
  }
  if (name.includes('CreateMultipartUpload') || name.includes('CompleteMultipartUpload')) return { classA: 1 };
  if (name.includes('ListObjectsV2') || name.includes('ListObjects')) return { classA: 1 };
  if (name.includes('PutObject') || name.includes('CopyObject')) return { classA: 1 };
  if (name.includes('HeadObject') || name.includes('GetObject')) return { classB: 1 };
  return {};
}

export async function instrumentedSend<Output>(
  uid: string,
  provider: ProviderConfig,
  client: S3Client,
  command: object,
): Promise<Output> {
  const constructorName =
    'constructor' in command && command.constructor && typeof command.constructor === 'function'
      ? command.constructor.name
      : '';
  const output = (await client.send(command as never)) as Output;
  await recordR2(uid, provider, classifyCommand(constructorName));
  return output;
}
