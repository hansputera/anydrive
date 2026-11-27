import 'server-only';
import { getAdminDb } from '@/lib/firebase/admin';

export async function hasPendingUpload(
  uid: string,
  match: { providerId?: string; prefix?: string; key?: string },
): Promise<boolean> {
  const db = getAdminDb();
  const now = Date.now();
  const [uploads, locks] = await Promise.all([
    db.collection(`users/${uid}/uploads`).get(),
    db.collection(`users/${uid}/uploadLocks`).get(),
  ]);
  const matches = (providerId: string, key: string, expiresAt: unknown) => {
    if (typeof expiresAt !== 'string' || new Date(expiresAt).getTime() <= now) return false;
    if (match.providerId && providerId !== match.providerId) return false;
    if (match.key && key !== match.key) return false;
    if (match.prefix && !key.startsWith(match.prefix)) return false;
    return true;
  };
  for (const doc of uploads.docs) {
    const data = doc.data();
    if (matches(String(data.providerId ?? ''), String(data.key ?? ''), data.expiresAt)) return true;
  }
  for (const doc of locks.docs) {
    const data = doc.data();
    if (matches(String(data.providerId ?? ''), String(data.key ?? ''), data.expiresAt)) return true;
  }
  return false;
}

export async function deleteProviderUploadState(uid: string, providerId: string): Promise<void> {
  const db = getAdminDb();
  const uploads = await db.collection(`users/${uid}/uploads`).get();
  const locks = await db.collection(`users/${uid}/uploadLocks`).get();
  const batch = db.batch();
  for (const doc of uploads.docs) {
    if (doc.data().providerId === providerId) batch.delete(doc.ref);
  }
  for (const doc of locks.docs) {
    if (doc.data().providerId === providerId) batch.delete(doc.ref);
  }
  await batch.commit();
}
