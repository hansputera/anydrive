import 'server-only';
import { getAdminDb } from '@/lib/firebase/admin';
import { getProviderConfig } from '@/lib/firestore/providers';
import { releaseUploadLock } from '@/lib/upload/locks';
import { releaseR2Upload, r2AccountId } from '@/lib/usage/r2';
import { adjustProviderStorage } from '@/lib/usage/state';
import { bustUserCache } from '@/lib/cache';
import type { FileEntry } from '@/types/drive';
import type { UploadSession } from '@/types/usage';

export async function finishUpload(
  uid: string,
  session: UploadSession & { logicalKey?: string },
  actualSize: number,
  warning?: string,
): Promise<FileEntry & { warning?: string }> {
  const provider = await getProviderConfig(uid, session.providerId);
  await adjustProviderStorage(uid, session.providerId, actualSize, 1);
  if (session.reserved && provider?.type === 'r2' && provider.endpoint) {
    await releaseR2Upload(uid, r2AccountId(provider.endpoint), session.id, {
      bytes: session.size,
      classA: session.estimatedClassAOps,
    }).catch(() => undefined);
  }
  if (session.lockId) await releaseUploadLock(uid, session.lockId);
  await getAdminDb().doc(`users/${uid}/uploads/${session.id}`).delete();
  bustUserCache(uid);
  const key = session.logicalKey ?? session.key;
  return {
    kind: 'file',
    id: `${session.providerId}:${key}`,
    providerId: session.providerId,
    providerName: provider?.name ?? 'Provider',
    providerType: provider?.type ?? 'custom',
    key,
    name: key.slice(key.lastIndexOf('/') + 1),
    parent: key.slice(0, key.lastIndexOf('/') + 1),
    size: actualSize,
    lastModified: new Date().toISOString(),
    etag: null,
    contentType: session.contentType,
    warning,
  };
}
