import 'server-only';
import { getAdminDb } from '@/lib/firebase/admin';
import type { ProviderConfig, PublicProvider, ProviderUsage } from '@/types/provider';
import { decryptSecret } from '@/lib/security/encryption';

function providerPath(uid: string, id: string): string {
  return `users/${uid}/providers/${id}`;
}

export function toProviderConfig(id: string, data: Record<string, unknown>): ProviderConfig {
  return {
    id,
    name: String(data.name ?? ''),
    type: (data.type as ProviderConfig['type']) ?? 'custom',
    endpoint: String(data.endpoint ?? ''),
    region: String(data.region ?? 'us-east-1'),
    bucket: String(data.bucket ?? ''),
    prefix: String(data.prefix ?? ''),
    forcePathStyle: Boolean(data.forcePathStyle),
    enabled: Boolean(data.enabled),
    priority: Number(data.priority ?? 0),
    accessKeyId: String(data.accessKeyId ?? ''),
    secretCipher: String(data.secretCipher ?? ''),
    createdAt: String(data.createdAt ?? ''),
    updatedAt: String(data.updatedAt ?? ''),
  };
}

export async function listProviderConfigs(uid: string, enabledOnly = false): Promise<ProviderConfig[]> {
  const db = getAdminDb();
  let query = db.collection(`users/${uid}/providers`).orderBy('priority', 'asc');
  if (enabledOnly) query = query.where('enabled', '==', true);
  const snapshot = await query.get();
  return snapshot.docs.map((doc) => toProviderConfig(doc.id, doc.data()));
}

export async function getProviderConfig(uid: string, id: string): Promise<ProviderConfig | null> {
  const doc = await getAdminDb().doc(providerPath(uid, id)).get();
  if (!doc.exists) return null;
  return toProviderConfig(doc.id, doc.data() ?? {});
}

export async function getProviderState(uid: string, providerId: string): Promise<ProviderUsage> {
  const doc = await getAdminDb().doc(`users/${uid}/providerState/${providerId}`).get();
  if (!doc.exists) return { storageBytes: null, objectCount: null, measuredAt: null, measuring: null };
  const data = doc.data() ?? {};
  const measure = data.measure;
  return {
    storageBytes: typeof data.storageBytes === 'number' ? data.storageBytes : null,
    objectCount: typeof data.objectCount === 'number' ? data.objectCount : null,
    measuredAt: typeof data.measuredAt === 'string' ? data.measuredAt : null,
    measuring:
      measure && typeof measure === 'object' && typeof measure.bytes === 'number'
        ? { bytes: measure.bytes, count: typeof measure.count === 'number' ? measure.count : 0 }
        : null,
  };
}

export function publicProvider(
  provider: ProviderConfig,
  usage: ProviderUsage,
  extra: Pick<PublicProvider, 'uploadEligible' | 'uploadBlockedReason' | 'r2Status'>,
): PublicProvider {
  return {
    id: provider.id,
    name: provider.name,
    type: provider.type,
    endpoint: provider.endpoint,
    region: provider.region,
    bucket: provider.bucket,
    prefix: provider.prefix,
    forcePathStyle: provider.forcePathStyle,
    enabled: provider.enabled,
    priority: provider.priority,
    createdAt: provider.createdAt,
    updatedAt: provider.updatedAt,
    accessKeyHint: provider.accessKeyId.slice(-4),
    usage,
    ...extra,
  };
}

export async function decryptProviderSecret(uid: string, provider: ProviderConfig): Promise<string> {
  return decryptSecret(uid, provider.id, provider.secretCipher);
}

export async function deleteProviderConfig(uid: string, id: string): Promise<void> {
  await getAdminDb().doc(providerPath(uid, id)).delete();
}

export async function providerCount(uid: string): Promise<number> {
  const snapshot = await getAdminDb().collection(`users/${uid}/providers`).count().get();
  return snapshot.data().count;
}
