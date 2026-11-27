import 'server-only';
import { createHash } from 'node:crypto';
import { getAdminDb } from '@/lib/firebase/admin';
import type { StarRecord } from '@/types/drive';

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 32);
}

export function starFileId(providerId: string, key: string): string {
  return `s_f_${hash(`${providerId}:${key}`)}`;
}

export function starFolderId(path: string): string {
  return `s_d_${hash(path)}`;
}

function toRecord(id: string, data: Record<string, unknown>): StarRecord {
  return {
    id,
    kind: data.kind === 'folder' ? 'folder' : 'file',
    path: String(data.path ?? ''),
    name: String(data.name ?? ''),
    providerId: typeof data.providerId === 'string' ? data.providerId : undefined,
    providerName: typeof data.providerName === 'string' ? data.providerName : undefined,
    size: typeof data.size === 'number' ? data.size : null,
    starredAt: String(data.starredAt ?? ''),
  };
}

export async function getStars(uid: string): Promise<StarRecord[]> {
  const snapshot = await getAdminDb().collection(`users/${uid}/stars`).get();
  return snapshot.docs
    .map((doc) => toRecord(doc.id, doc.data()))
    .sort((a, b) => b.starredAt.localeCompare(a.starredAt));
}

export async function setStar(
  uid: string,
  target: {
    kind: 'file' | 'folder';
    path: string;
    name: string;
    providerId?: string;
    providerName?: string;
    size?: number | null;
  },
  starred: boolean,
): Promise<StarRecord | null> {
  const id = target.kind === 'file' ? starFileId(target.providerId ?? '', target.path) : starFolderId(target.path);
  const ref = getAdminDb().doc(`users/${uid}/stars/${id}`);
  if (!starred) {
    await ref.delete();
    return null;
  }
  const record: StarRecord = {
    id,
    kind: target.kind,
    path: target.path,
    name: target.name,
    ...(target.kind === 'file'
      ? {
          providerId: target.providerId,
          providerName: target.providerName,
          size: target.size ?? null,
        }
      : {}),
    starredAt: new Date().toISOString(),
  };
  await ref.set(record, { merge: true });
  return record;
}

export async function updateStarsForFileMove(
  uid: string,
  providerId: string,
  oldKey: string,
  newKey: string,
): Promise<void> {
  const oldRef = getAdminDb().doc(`users/${uid}/stars/${starFileId(providerId, oldKey)}`);
  const snap = await oldRef.get();
  if (!snap.exists) return;
  const data = snap.data() ?? {};
  const newId = starFileId(providerId, newKey);
  await getAdminDb().doc(`users/${uid}/stars/${newId}`).set(
    {
      ...data,
      path: newKey,
      name: newKey.slice(newKey.lastIndexOf('/') + 1),
    },
    { merge: true },
  );
  if (newId !== oldRef.id) await oldRef.delete();
}

export async function updateStarsForFolderMove(uid: string, oldPrefix: string, newPrefix: string): Promise<void> {
  const snapshot = await getAdminDb().collection(`users/${uid}/stars`).get();
  const docs = snapshot.docs.filter((doc) => {
    const data = doc.data();
    return data.path === oldPrefix || String(data.path ?? '').startsWith(oldPrefix);
  });
  if (!docs.length) return;
  for (let index = 0; index < docs.length; index += 400) {
    const batch = getAdminDb().batch();
    for (const doc of docs.slice(index, index + 400)) {
      const data = doc.data();
      const oldPath = String(data.path ?? '');
      const nextPath = `${newPrefix}${oldPath.slice(oldPrefix.length)}`;
      if (data.kind === 'folder') {
        const nextId = starFolderId(nextPath);
        const ref = getAdminDb().doc(`users/${uid}/stars/${nextId}`);
        batch.set(ref, { ...data, path: nextPath, name: nextPath.slice(0, -1).slice(nextPath.lastIndexOf('/', nextPath.length - 2) + 1) }, { merge: true });
        if (nextId !== doc.id) batch.delete(doc.ref);
      } else {
        batch.update(doc.ref, { path: nextPath, name: nextPath.slice(nextPath.lastIndexOf('/') + 1) });
      }
    }
    await batch.commit();
  }
}

export async function deleteStarsUnder(
  uid: string,
  match: { path: string; providerId?: string; exact?: boolean },
): Promise<void> {
  const snapshot = await getAdminDb().collection(`users/${uid}/stars`).get();
  const docs = snapshot.docs.filter((doc) => {
    const data = doc.data();
    if (match.providerId && data.providerId !== match.providerId) return false;
    const path = String(data.path ?? '');
    return match.exact ? path === match.path : path === match.path || path.startsWith(match.path);
  });
  for (let index = 0; index < docs.length; index += 400) {
    const batch = getAdminDb().batch();
    for (const doc of docs.slice(index, index + 400)) batch.delete(doc.ref);
    await batch.commit();
  }
}

export async function isStarred(uid: string, id: string): Promise<boolean> {
  const doc = await getAdminDb().doc(`users/${uid}/stars/${id}`).get();
  return doc.exists;
}
