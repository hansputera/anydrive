import 'server-only';
import { createHash } from 'node:crypto';
import type { S3Client } from '@aws-sdk/client-s3';
import { HeadObjectCommand, type HeadObjectCommandOutput } from '@aws-sdk/client-s3';
import { getAdminDb } from '@/lib/firebase/admin';
import type { ProviderConfig } from '@/types/provider';
import { providerKey } from '@/lib/s3/paths';
import { candidateName } from '@/lib/upload/names';
import { instrumentedSend } from '@/lib/usage/record';
import { UPLOAD_EXPIRY_MS } from '@/lib/constants';

function lockId(providerId: string, key: string): string {
  return createHash('sha256').update(`${providerId}\0${key}`).digest('hex').slice(0, 32);
}

export async function claimUploadLock(
  uid: string,
  providerId: string,
  key: string,
): Promise<string | null> {
  const db = getAdminDb();
  const id = lockId(providerId, key);
  const ref = db.doc(`users/${uid}/uploadLocks/${id}`);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const existing = snap.data();
    if (existing && typeof existing.expiresAt === 'string' && new Date(existing.expiresAt).getTime() > Date.now()) {
      return null;
    }
    tx.set(ref, {
      providerId,
      key,
      expiresAt: new Date(Date.now() + UPLOAD_EXPIRY_MS).toISOString(),
      updatedAt: new Date().toISOString(),
    });
    return id;
  });
}

export async function releaseUploadLock(uid: string, id: string): Promise<void> {
  await getAdminDb().doc(`users/${uid}/uploadLocks/${id}`).delete().catch(() => undefined);
}

export async function refreshUploadLock(uid: string, id: string): Promise<void> {
  await getAdminDb()
    .doc(`users/${uid}/uploadLocks/${id}`)
    .set(
      {
        expiresAt: new Date(Date.now() + UPLOAD_EXPIRY_MS).toISOString(),
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    )
    .catch(() => undefined);
}

export async function ensureUniqueKey(
  uid: string,
  provider: ProviderConfig,
  client: S3Client,
  folderPath: string,
  requestedName: string,
): Promise<{ logicalKey: string; s3Key: string; lockId: string; name: string } | null> {
  for (let index = 0; index < 50; index += 1) {
    const candidate = candidateName(requestedName, index);
    const logicalKey = `${folderPath}${candidate}`;
    const s3Key = providerKey(provider.prefix, logicalKey);
    const head = await instrumentedSend<HeadObjectCommandOutput | null>(
      uid,
      provider,
      client,
      new HeadObjectCommand({ Bucket: provider.bucket, Key: s3Key }),
    ).catch(() => null);
    if (head) continue;
    const claimed = await claimUploadLock(uid, provider.id, s3Key);
    if (!claimed) continue;
    return { logicalKey, s3Key, lockId: claimed, name: candidate };
  }
  return null;
}
