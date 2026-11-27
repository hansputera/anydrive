import 'server-only';
import { getAdminDb } from '@/lib/firebase/admin';

export async function adjustProviderStorage(
  uid: string,
  providerId: string,
  deltaBytes: number,
  deltaObjects: number,
): Promise<void> {
  const ref = getAdminDb().doc(`users/${uid}/providerState/${providerId}`);
  await getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data() ?? {};
    const bytes = Math.max(0, (typeof data.storageBytes === 'number' ? data.storageBytes : 0) + deltaBytes);
    const objects = Math.max(0, (typeof data.objectCount === 'number' ? data.objectCount : 0) + deltaObjects);
    tx.set(
      ref,
      {
        storageBytes: bytes,
        objectCount: objects,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
  });
}

export async function setMeasuredStorage(
  uid: string,
  providerId: string,
  storageBytes: number,
  objectCount: number,
): Promise<void> {
  await getAdminDb().doc(`users/${uid}/providerState/${providerId}`).set(
    {
      storageBytes,
      objectCount,
      measuredAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      measure: null,
    },
    { merge: true },
  );
}

export async function resetProviderState(uid: string, providerId: string): Promise<void> {
  await getAdminDb().doc(`users/${uid}/providerState/${providerId}`).set(
    {
      storageBytes: null,
      objectCount: null,
      measuredAt: null,
      measure: null,
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  );
}
