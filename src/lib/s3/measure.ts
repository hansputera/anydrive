import 'server-only';
import { ListObjectsV2Command, type ListObjectsV2CommandOutput } from '@aws-sdk/client-s3';
import { getAdminDb } from '@/lib/firebase/admin';
import { getProviderConfig } from '@/lib/firestore/providers';
import { setMeasuredStorage } from '@/lib/usage/state';
import { instrumentedSend } from '@/lib/usage/record';
import { createProviderClient } from '@/lib/s3/client';

const PAGE_SIZE = 1_000;
const MAX_PAGES = 10;
const BUDGET_MS = 20_000;

export type MeasureResult = {
  complete: boolean;
  nextCursor: string | null;
  storageBytes: number;
  objectCount: number;
};

export async function measureStorage(
  uid: string,
  providerId: string,
  options: { cursor?: string | null; reset?: boolean } = {},
): Promise<MeasureResult> {
  const provider = await getProviderConfig(uid, providerId);
  if (!provider) throw new Error('Provider not found.');
  const doc = getAdminDb().doc(`users/${uid}/providerState/${providerId}`);
  const snapshot = await doc.get();
  const data = snapshot.data() ?? {};
  const storedMeasure =
    data.measure && typeof data.measure === 'object'
      ? {
          bytes: typeof data.measure.bytes === 'number' ? data.measure.bytes : 0,
          count: typeof data.measure.count === 'number' ? data.measure.count : 0,
          cursor: typeof data.measure.cursor === 'string' ? data.measure.cursor : null,
        }
      : { bytes: 0, count: 0, cursor: null };

  let bytes = options.reset ? 0 : storedMeasure.bytes;
  let count = options.reset ? 0 : storedMeasure.count;
  let token = options.reset ? null : options.cursor !== undefined ? options.cursor : storedMeasure.cursor;
  const client = await createProviderClient(uid, provider);
  const started = Date.now();
  let pages = 0;
  let complete = false;

  while (pages < MAX_PAGES) {
    if (Date.now() - started > BUDGET_MS) break;
    const response = await instrumentedSend<ListObjectsV2CommandOutput>(
      uid,
      provider,
      client,
      new ListObjectsV2Command({
        Bucket: provider.bucket,
        Prefix: provider.prefix,
        MaxKeys: PAGE_SIZE,
        ContinuationToken: token ?? undefined,
      }),
    );
    pages += 1;
    for (const item of response.Contents ?? []) {
      count += 1;
      bytes += item.Size ?? 0;
    }
    token = response.NextContinuationToken ?? null;
    await doc.set(
      {
        measure: { bytes, count, cursor: token, updatedAt: new Date().toISOString() },
      },
      { merge: true },
    );
    if (!token) {
      complete = true;
      break;
    }
  }

  if (complete) {
    await setMeasuredStorage(uid, providerId, bytes, count);
    return { complete: true, nextCursor: null, storageBytes: bytes, objectCount: count };
  }
  return { complete: false, nextCursor: token, storageBytes: bytes, objectCount: count };
}
