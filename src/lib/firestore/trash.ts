import 'server-only';
import { createHash } from 'node:crypto';
import { getAdminDb } from '@/lib/firebase/admin';
import type { TrashRecord } from '@/types/drive';

export class TrashError extends Error {
  status = 410;
  code = 'TRASHED';
  constructor(message = 'This item is in the trash.') {
    super(message);
  }
}

export function trashFileId(providerId: string, key: string): string {
  return `f_${createHash('sha256').update(`${providerId}\0${key}`).digest('hex').slice(0, 32)}`;
}

export function trashFolderId(path: string): string {
  return `d_${createHash('sha256').update(path).digest('hex').slice(0, 32)}`;
}

export function toTrashRecord(id: string, data: Record<string, unknown>): TrashRecord {
  return {
    id,
    kind: data.kind === 'folder' ? 'folder' : 'file',
    name: String(data.name ?? ''),
    path: String(data.path ?? ''),
    parent: String(data.parent ?? ''),
    providerId: typeof data.providerId === 'string' ? data.providerId : undefined,
    providerName: typeof data.providerName === 'string' ? data.providerName : undefined,
    providerIds: Array.isArray(data.providerIds) ? (data.providerIds as string[]) : undefined,
    providerNames: Array.isArray(data.providerNames) ? (data.providerNames as string[]) : undefined,
    size: typeof data.size === 'number' ? data.size : null,
    deletedAt: String(data.deletedAt ?? ''),
  };
}

export async function getTrashForParent(uid: string, parent: string): Promise<TrashRecord[]> {
  const records: TrashRecord[] = [];
  let last: unknown = null;
  for (;;) {
    let query = getAdminDb()
      .collection(`users/${uid}/trash`)
      .where('parent', '==', parent)
      .limit(500);
    if (last) query = query.startAfter(last);
    const snapshot = await query.get();
    for (const doc of snapshot.docs) {
      records.push(toTrashRecord(doc.id, doc.data()));
    }
    if (snapshot.size < 500) break;
    last = snapshot.docs[snapshot.docs.length - 1];
  }
  records.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  return records;
}

export async function getAllTrash(uid: string): Promise<TrashRecord[]> {
  const snapshot = await getAdminDb().collection(`users/${uid}/trash`).get();
  return snapshot.docs
    .map((doc) => toTrashRecord(doc.id, doc.data()))
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

export async function getTrashFolderIndex(uid: string): Promise<Set<string>> {
  const paths = new Set<string>();
  let last: unknown = null;
  for (;;) {
    let query = getAdminDb()
      .collection(`users/${uid}/trash`)
      .where('kind', '==', 'folder')
      .limit(500);
    if (last) query = query.startAfter(last);
    const snapshot = await query.get();
    for (const doc of snapshot.docs) {
      paths.add(String(doc.data().path ?? ''));
    }
    if (snapshot.size < 500) break;
    last = snapshot.docs[snapshot.docs.length - 1];
  }
  return paths;
}

export async function getTrashFileIndex(uid: string): Promise<{ paths: Set<string>; truncated: boolean }> {
  const paths = new Set<string>();
  let last: unknown = null;
  let count = 0;
  for (;;) {
    let query = getAdminDb()
      .collection(`users/${uid}/trash`)
      .where('kind', '==', 'file')
      .limit(1000);
    if (last) query = query.startAfter(last);
    const snapshot = await query.get();
    for (const doc of snapshot.docs) {
      paths.add(String(doc.data().path ?? ''));
      count += 1;
      if (count >= 5_000) return { paths, truncated: true };
    }
    if (snapshot.size < 1_000) break;
    last = snapshot.docs[snapshot.docs.length - 1];
  }
  return { paths, truncated: false };
}

export function folderAncestors(path: string): string[] {
  const normalized = path.endsWith('/') ? path : path.slice(0, path.lastIndexOf('/') + 1);
  if (!normalized) return [];
  const segments = normalized.slice(0, -1).split('/');
  const out: string[] = [];
  let current = '';
  for (const segment of segments) {
    current += `${segment}/`;
    out.push(current);
  }
  return out;
}

export async function assertActive(
  uid: string,
  providerId: string | undefined,
  keyOrPrefix: string,
): Promise<void> {
  const db = getAdminDb();
  if (providerId && !keyOrPrefix.endsWith('/')) {
    const fileDoc = await db.doc(`users/${uid}/trash/${trashFileId(providerId, keyOrPrefix)}`).get();
    if (fileDoc.exists) throw new TrashError('This file is in the trash.');
  }
  const ancestors = folderAncestors(keyOrPrefix);
  for (const ancestor of ancestors) {
    const doc = await db.doc(`users/${uid}/trash/${trashFolderId(ancestor)}`).get();
    if (doc.exists) throw new TrashError('This item is inside a folder in the trash.');
  }
}

export function isHiddenByFolders(path: string, folders: Set<string>): boolean {
  const ancestors = folderAncestors(path);
  return ancestors.some((ancestor) => folders.has(ancestor));
}

export async function isFileTrashed(
  uid: string,
  providerId: string,
  key: string,
  folders: Set<string>,
  filePaths: Set<string>,
  fileIndexTruncated: boolean,
): Promise<boolean> {
  if (isHiddenByFolders(key, folders)) return true;
  if (filePaths.has(key)) return true;
  if (!fileIndexTruncated) return false;
  const doc = await getAdminDb().doc(`users/${uid}/trash/${trashFileId(providerId, key)}`).get();
  return doc.exists;
}

export async function assertTrashTargetsActive(
  uid: string,
  targets: { providerId?: string; path: string }[],
): Promise<void> {
  for (const target of targets) {
    await assertActive(uid, target.providerId, target.path);
  }
}
