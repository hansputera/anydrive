import 'server-only';
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase/admin';
import { R2_FREE_TIER, R2_PAUSE_RATIO, R2_WARNING_RATIO, UPLOAD_EXPIRY_MS } from '@/lib/constants';
import type { ProviderConfig, ProviderUsage, R2Status } from '@/types/provider';
import type { R2UsageDoc } from '@/types/usage';

export type R2Reservation = { bytes: number; classA: number };
export type R2Requested = { sizeBytes: number; estimatedClassAOps: number };

export function r2AccountHost(endpoint: string): string {
  try {
    return new URL(endpoint).host.toLowerCase();
  } catch {
    return endpoint.toLowerCase();
  }
}

export function r2AccountId(endpoint: string): string {
  return createHash('sha256').update(r2AccountHost(endpoint)).digest('hex').slice(0, 16);
}

export function monthKey(date = new Date()): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function usageDocId(accountId: string, month = monthKey()): string {
  return `${accountId}_${month}`;
}

export async function getR2Usage(uid: string, accountId: string): Promise<R2UsageDoc> {
  const doc = await getAdminDb().doc(`users/${uid}/r2Usage/${usageDocId(accountId)}`).get();
  const data = doc.data();
  return {
    accountId,
    accountHost: typeof data?.accountHost === 'string' ? data.accountHost : '',
    month: typeof data?.month === 'string' ? data.month : monthKey(),
    classA: typeof data?.classA === 'number' ? data.classA : 0,
    classB: typeof data?.classB === 'number' ? data.classB : 0,
    updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : '',
  };
}

function liveReservation(data: Record<string, unknown> | undefined): R2Reservation {
  const updatedAt = typeof data?.updatedAt === 'string' ? new Date(data.updatedAt).getTime() : 0;
  if (updatedAt && Date.now() - updatedAt > UPLOAD_EXPIRY_MS) return { bytes: 0, classA: 0 };
  return {
    bytes: typeof data?.bytes === 'number' ? data.bytes : 0,
    classA: typeof data?.classA === 'number' ? data.classA : 0,
  };
}

export async function getReservation(uid: string, accountId: string): Promise<R2Reservation> {
  const doc = await getAdminDb().doc(`users/${uid}/r2Reservations/${accountId}`).get();
  return liveReservation(doc.data());
}

export function getR2Status(
  accountProviders: { provider: ProviderConfig; state: ProviderUsage }[],
  usage: R2UsageDoc,
  reservation: R2Reservation,
  requested: R2Requested = { sizeBytes: 0, estimatedClassAOps: 0 },
): R2Status {
  const storageUnknown = accountProviders.some((entry) => entry.state.measuredAt === null);
  const measuredStorage = accountProviders.reduce((sum, entry) => sum + (entry.state.storageBytes ?? 0), 0);
  const projectedBytes = measuredStorage + reservation.bytes + requested.sizeBytes;
  const projectedClassA = usage.classA + reservation.classA + requested.estimatedClassAOps;
  const ratios = {
    storage: projectedBytes / R2_FREE_TIER.storageBytes,
    classA: projectedClassA / R2_FREE_TIER.classA,
    classB: usage.classB / R2_FREE_TIER.classB,
  };
  const maxRatio = Math.max(ratios.storage, ratios.classA, ratios.classB);
  const uploadBlocked =
    storageUnknown ||
    ratios.storage >= R2_PAUSE_RATIO ||
    ratios.classA >= R2_PAUSE_RATIO ||
    ratios.classB >= R2_PAUSE_RATIO;

  let level: R2Status['level'] = 'ok';
  if (storageUnknown) level = 'unmeasured';
  else if (maxRatio >= 1) level = 'exceeded';
  else if (maxRatio >= R2_PAUSE_RATIO) level = 'paused';
  else if (maxRatio >= R2_WARNING_RATIO) level = 'warning';

  let reason: string | null = null;
  if (storageUnknown) reason = 'R2 storage is not measured yet. Measure storage before uploading.';
  else if (ratios.storage >= R2_PAUSE_RATIO) {
    reason = `R2 storage projected at ${Math.round(ratios.storage * 100)}% (paused at ${Math.round(R2_PAUSE_RATIO * 100)}%).`;
  } else if (ratios.classA >= R2_PAUSE_RATIO) {
    reason = `R2 Class A projected at ${Math.round(ratios.classA * 100)}% (paused at ${Math.round(R2_PAUSE_RATIO * 100)}%).`;
  } else if (ratios.classB >= R2_PAUSE_RATIO) {
    reason = `R2 Class B at ${Math.round(ratios.classB * 100)}% (paused at ${Math.round(R2_PAUSE_RATIO * 100)}%).`;
  }

  return {
    level,
    uploadBlocked,
    storageUnknown,
    ratios,
    limits: R2_FREE_TIER,
    reason,
  };
}

export class R2LimitError extends Error {
  code = 'R2_LIMIT';
  status: R2Status;
  constructor(status: R2Status) {
    super(status.reason ?? 'R2 uploads are paused.');
    this.status = status;
  }
}

export async function reserveR2Upload(
  uid: string,
  accountId: string,
  providers: { provider: ProviderConfig; state: ProviderUsage }[],
  usage: R2UsageDoc,
  uploadId: string,
  requested: R2Requested,
): Promise<void> {
  const db = getAdminDb();
  const reservationRef = db.doc(`users/${uid}/r2Reservations/${accountId}`);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(reservationRef);
    const current = liveReservation(snap.data());
    const combined = {
      bytes: current.bytes + requested.sizeBytes,
      classA: current.classA + requested.estimatedClassAOps,
    };
    const status = getR2Status(providers, usage, combined, { sizeBytes: 0, estimatedClassAOps: 0 });
    if (status.uploadBlocked) throw new R2LimitError(status);
    tx.set(
      reservationRef,
      {
        bytes: combined.bytes,
        classA: combined.classA,
        updatedAt: new Date().toISOString(),
        uploadIds: FieldValue.arrayUnion(uploadId),
      },
      { merge: true },
    );
  });
}

export async function releaseR2Upload(
  uid: string,
  accountId: string,
  uploadId: string,
  reserved: R2Reservation,
): Promise<void> {
  const db = getAdminDb();
  const ref = db.doc(`users/${uid}/r2Reservations/${accountId}`);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const data = snap.data() ?? {};
    const bytes = Math.max(0, (typeof data.bytes === 'number' ? data.bytes : 0) - Math.max(0, reserved.bytes));
    const classA = Math.max(
      0,
      (typeof data.classA === 'number' ? data.classA : 0) - Math.max(0, reserved.classA),
    );
    tx.set(
      ref,
      {
        bytes,
        classA,
        updatedAt: new Date().toISOString(),
        uploadIds: FieldValue.arrayRemove(uploadId),
      },
      { merge: true },
    );
  });
}
