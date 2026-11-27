import 'server-only';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { ApiError } from '@/lib/auth/api';
import { getAdminDb } from '@/lib/firebase/admin';
import type { SessionUser } from '@/lib/auth/server';
import { optionalApiUser } from '@/lib/auth/server';
import { getProviderConfig, listProviderConfigs } from '@/lib/firestore/providers';
import { assertActive } from '@/lib/firestore/trash';
import { headObject, listPrefixExists } from '@/lib/s3/operations';
import { createProviderClient } from '@/lib/s3/client';
import { assertLogicalKey, normalizeFolderPath, PathError, safeName } from '@/lib/s3/paths';
import type {
  FileEntry,
  PublicShareView,
  ShareAccess,
  ShareKind,
  ShareRecipient,
  ShareRole,
  ShareTargetInput,
  ShareView,
} from '@/types/drive';

export type StoredShare = ShareView & {
  token: string;
  tokenHash: string;
  allowedEmails: string[];
};

export type ShareSettings = {
  access: ShareAccess;
  role: ShareRole;
  allowedEmails: string[];
  recipients?: ShareRecipient[];
  expiresInSeconds: number | null;
};

export type ShareAuthorization =
  | { ok: true; user: SessionUser | null; role: ShareRole }
  | { ok: false; requiresAuth: boolean; reason: string };

const MAX_EMAILS = 50;

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function emailHash(email: string): string {
  return sha256(email.trim().toLowerCase());
}

export function normalizeShareEmails(emails: string[]): string[] {
  const unique = new Set<string>();
  for (const raw of emails) {
    const email = raw.trim().toLowerCase();
    if (!email) continue;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ApiError(400, 'INVALID_EMAIL', `“${raw}” is not a valid email address.`);
    }
    unique.add(email);
    if (unique.size > MAX_EMAILS) throw new ApiError(400, 'TOO_MANY_EMAILS', `Share with at most ${MAX_EMAILS} people.`);
  }
  return [...unique];
}

export function normalizeShareRecipients(
  recipients: ShareRecipient[] | undefined,
  allowedEmails: string[],
  fallbackRole: ShareRole,
): ShareRecipient[] {
  const normalized = new Map<string, ShareRole>();
  if (recipients?.length) {
    for (const recipient of recipients) {
      const email = normalizeShareEmails([recipient.email])[0];
      if (!email) throw new ApiError(400, 'INVALID_EMAIL', 'Enter a valid email address.');
      normalized.set(email, recipient.role === 'editor' ? 'editor' : 'viewer');
      if (normalized.size > MAX_EMAILS) throw new ApiError(400, 'TOO_MANY_EMAILS', `Share with at most ${MAX_EMAILS} people.`);
    }
  } else {
    for (const email of normalizeShareEmails(allowedEmails)) normalized.set(email, fallbackRole);
  }
  return [...normalized.entries()].map(([email, role]) => ({ email, role }));
}

export function shareRoleFor(share: StoredShare, email: string | null): ShareRole | null {
  if (!email) return null;
  return share.recipients.find((recipient) => recipient.email === email.trim().toLowerCase())?.role ?? null;
}

export function shareUrl(token: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
  return `${base}/s/${token}`;
}

function toView(share: StoredShare): ShareView {
  return {
    id: share.id,
    kind: share.kind,
    name: share.name,
    path: share.path,
    providerId: share.providerId,
    access: share.access,
    role: share.role,
    allowedEmails: share.allowedEmails,
    recipients: share.recipients,
    expiresAt: share.expiresAt,
    createdAt: share.createdAt,
    ownerUid: share.ownerUid,
    ownerName: share.ownerName,
    ownerEmail: share.ownerEmail,
    url: shareUrl(share.token),
  };
}

export function toPublicView(share: StoredShare): PublicShareView {
  const view = toView(share);
  return {
    id: view.id,
    kind: view.kind,
    name: view.name,
    path: view.path,
    providerId: view.providerId,
    access: view.access,
    role: view.role,
    expiresAt: view.expiresAt,
    createdAt: view.createdAt,
    ownerName: view.ownerName,
    ownerEmail: view.ownerEmail,
    url: view.url,
  };
}

function fromDoc(id: string, data: Record<string, unknown>): StoredShare {
  const role: ShareRole = data.role === 'editor' ? 'editor' : 'viewer';
  const allowedEmails = Array.isArray(data.allowedEmails)
    ? data.allowedEmails.filter((email): email is string => typeof email === 'string')
    : [];
  const storedRecipients = Array.isArray(data.recipients)
    ? data.recipients.flatMap((recipient): ShareRecipient[] => {
        if (!recipient || typeof recipient !== 'object') return [];
        const email = 'email' in recipient && typeof recipient.email === 'string' ? recipient.email.trim().toLowerCase() : '';
        const recipientRole = 'role' in recipient && recipient.role === 'editor' ? 'editor' : 'viewer';
        return email ? [{ email, role: recipientRole }] : [];
      })
    : [];
  const recipients =
    storedRecipients.length > 0
      ? storedRecipients
      : allowedEmails.map((email) => ({ email: email.trim().toLowerCase(), role }));
  return {
    id,
    kind: data.kind === 'folder' ? 'folder' : 'file',
    name: String(data.name ?? ''),
    path: String(data.path ?? ''),
    providerId: typeof data.providerId === 'string' ? data.providerId : null,
    access: data.access === 'anyone' ? 'anyone' : 'restricted',
    role,
    allowedEmails: recipients.map((recipient) => recipient.email),
    recipients,
    expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : null,
    createdAt: String(data.createdAt ?? ''),
    ownerUid: String(data.ownerUid ?? ''),
    ownerName: String(data.ownerName ?? ''),
    ownerEmail: String(data.ownerEmail ?? ''),
    token: String(data.token ?? ''),
    tokenHash: String(data.tokenHash ?? ''),
    url: '',
  };
}

export async function getOwnedShare(uid: string, id: string): Promise<StoredShare | null> {
  const doc = await getAdminDb().doc(`users/${uid}/shares/${id}`).get();
  if (!doc.exists) return null;
  return fromDoc(doc.id, doc.data() ?? {});
}

export async function listOwnedShares(uid: string): Promise<ShareView[]> {
  const snapshot = await getAdminDb().collection(`users/${uid}/shares`).get();
  return snapshot.docs
    .map((doc) => fromDoc(doc.id, doc.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(toView);
}

async function folderHasContent(uid: string, path: string): Promise<boolean> {
  const providers = await listProviderConfigs(uid, false);
  for (const provider of providers) {
    if (await listPrefixExists(uid, provider, `${provider.prefix}${path}`).catch(() => false)) return true;
  }
  return false;
}

async function validateTarget(uid: string, target: ShareTargetInput): Promise<{
  kind: ShareKind;
  name: string;
  path: string;
  providerId: string | null;
}> {
  if (target.kind === 'file') {
    const provider = await getProviderConfig(uid, target.providerId);
    if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'Provider not found or disabled.');
    let key: string;
    try {
      key = assertLogicalKey(target.key);
    } catch (error) {
      if (error instanceof PathError) throw new ApiError(400, error.code, error.message);
      throw error;
    }
    await assertActive(uid, provider.id, key);
    const client = await createProviderClient(uid, provider);
    const head = await headObject(uid, provider, client, `${provider.prefix}${key}`);
    if (!head) throw new ApiError(404, 'NOT_FOUND', 'The file no longer exists.');
    return { kind: 'file', name: safeName(target.name || key.slice(key.lastIndexOf('/') + 1)), path: key, providerId: provider.id };
  }

  let path: string;
  try {
    path = normalizeFolderPath(target.path);
  } catch (error) {
    if (error instanceof PathError) throw new ApiError(400, error.code, error.message);
    throw error;
  }
  if (!path) throw new ApiError(400, 'VALIDATION', 'The drive root cannot be shared.');
  await assertActive(uid, undefined, path);
  if (!(await folderHasContent(uid, path))) throw new ApiError(404, 'NOT_FOUND', 'The folder no longer exists.');
  const withoutSlash = path.slice(0, -1);
  return {
    kind: 'folder',
    name: safeName(target.name || withoutSlash.slice(withoutSlash.lastIndexOf('/') + 1)),
    path,
    providerId: null,
  };
}

function shareDocPath(uid: string, id: string): string {
  return `users/${uid}/shares/${id}`;
}

function accessDocPath(email: string, shareId: string): string {
  return `shareAccess/${emailHash(email)}/shares/${shareId}`;
}

async function writeAccessDocs(uid: string, share: StoredShare): Promise<void> {
  if (share.access !== 'restricted') return;
  const db = getAdminDb();
  const batch = db.batch();
  for (const { email } of share.recipients) {
    batch.set(db.doc(accessDocPath(email, share.id)), {
      ownerUid: uid,
      shareId: share.id,
      email,
      createdAt: share.createdAt,
    });
  }
  await batch.commit();
}

async function deleteAccessDocs(_uid: string, share: StoredShare): Promise<void> {
  const db = getAdminDb();
  const batch = db.batch();
  for (const { email } of share.recipients) {
    batch.delete(db.doc(accessDocPath(email, share.id)));
  }
  await batch.commit();
}

export async function getSharedFileEntry(share: StoredShare): Promise<FileEntry> {
  if (share.kind !== 'file' || !share.providerId) throw new ApiError(404, 'NOT_FOUND', 'This is not a file share.');
  const provider = await getProviderConfig(share.ownerUid, share.providerId);
  if (!provider || !provider.enabled) throw new ApiError(404, 'NOT_FOUND', 'The provider is disabled.');
  await assertActive(share.ownerUid, provider.id, share.path);
  const client = await createProviderClient(share.ownerUid, provider);
  const head = await headObject(share.ownerUid, provider, client, `${provider.prefix}${share.path}`);
  if (!head) throw new ApiError(404, 'NOT_FOUND', 'The file no longer exists.');
  return {
    kind: 'file',
    id: `${provider.id}:${share.path}`,
    providerId: provider.id,
    providerName: provider.name,
    providerType: provider.type,
    key: share.path,
    name: share.name,
    parent: share.path.slice(0, share.path.lastIndexOf('/') + 1),
    size: head.ContentLength ?? 0,
    lastModified: head.LastModified?.toISOString() ?? share.createdAt,
    etag: head.ETag?.replace(/"/g, '') ?? null,
    contentType: head.ContentType ?? null,
  };
}

export async function createShare(
  uid: string,
  user: SessionUser,
  target: ShareTargetInput,
  settings: ShareSettings,
): Promise<ShareView> {
  const normalized = await validateTarget(uid, target);
  let recipients: ShareRecipient[] =
    settings.access === 'restricted'
      ? normalizeShareRecipients(settings.recipients, settings.allowedEmails ?? [], settings.role)
      : [];
  if (settings.access === 'restricted' && recipients.length === 0) {
    throw new ApiError(400, 'SHARE_EMAILS_REQUIRED', 'Add at least one email for a restricted share.');
  }
  if (normalized.kind === 'file') recipients = recipients.map((recipient) => ({ ...recipient, role: 'viewer' }));
  const allowedEmails = recipients.map((recipient) => recipient.email);
  const role: ShareRole =
    normalized.kind === 'file'
      ? 'viewer'
      : settings.access === 'anyone'
        ? settings.role
        : recipients.every((recipient) => recipient.role === 'editor')
          ? 'editor'
          : 'viewer';
  const expiresIn = settings.expiresInSeconds;
  const expiresAt = expiresIn && expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;
  const id = randomUUID();
  const token = randomBytes(32).toString('base64url');
  const tokenHash = sha256(token);
  const now = new Date().toISOString();
  const share: StoredShare = {
    id,
    kind: normalized.kind,
    name: normalized.name,
    path: normalized.path,
    providerId: normalized.providerId,
    access: settings.access,
    role,
    allowedEmails,
    recipients,
    expiresAt,
    createdAt: now,
    ownerUid: uid,
    ownerName: user.displayName ?? user.email ?? 'AnyDrive owner',
    ownerEmail: user.email ?? '',
    token,
    tokenHash,
    url: shareUrl(token),
  };
  const db = getAdminDb();
  const batch = db.batch();
  batch.set(db.doc(shareDocPath(uid, id)), {
    ...share,
    token,
    tokenHash,
    updatedAt: now,
  });
  batch.set(db.doc(`shareLinks/${tokenHash}`), {
    ownerUid: uid,
    shareId: id,
    expiresAt,
    createdAt: now,
  });
  await batch.commit();
  await writeAccessDocs(uid, share);
  return toView(share);
}

export async function updateShare(
  uid: string,
  id: string,
  settings: ShareSettings,
): Promise<ShareView> {
  const existing = await getOwnedShare(uid, id);
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Share not found.');
  let recipients: ShareRecipient[] =
    settings.access === 'restricted'
      ? normalizeShareRecipients(settings.recipients, settings.allowedEmails ?? [], settings.role)
      : [];
  if (settings.access === 'restricted' && recipients.length === 0) {
    throw new ApiError(400, 'SHARE_EMAILS_REQUIRED', 'Add at least one email for a restricted share.');
  }
  if (existing.kind === 'file') recipients = recipients.map((recipient) => ({ ...recipient, role: 'viewer' }));
  const allowedEmails = recipients.map((recipient) => recipient.email);
  const role: ShareRole =
    existing.kind === 'file'
      ? 'viewer'
      : settings.access === 'anyone'
        ? settings.role
        : recipients.every((recipient) => recipient.role === 'editor')
          ? 'editor'
          : 'viewer';
  const expiresAt =
    settings.expiresInSeconds && settings.expiresInSeconds > 0
      ? new Date(Date.now() + settings.expiresInSeconds * 1000).toISOString()
      : null;
  const updated: StoredShare = {
    ...existing,
    access: settings.access,
    role,
    allowedEmails,
    recipients,
    expiresAt,
  };
  const db = getAdminDb();
  const batch = db.batch();
  batch.update(db.doc(shareDocPath(uid, id)), {
    access: updated.access,
    role: updated.role,
    allowedEmails: updated.allowedEmails,
    recipients: updated.recipients,
    expiresAt: updated.expiresAt,
    updatedAt: new Date().toISOString(),
  });
  batch.update(db.doc(`shareLinks/${existing.tokenHash}`), { expiresAt });
  await batch.commit();
  await deleteAccessDocs(uid, existing);
  await writeAccessDocs(uid, updated);
  return toView(updated);
}

export async function revokeShare(uid: string, id: string): Promise<void> {
  const existing = await getOwnedShare(uid, id);
  if (!existing) return;
  const db = getAdminDb();
  const batch = db.batch();
  batch.delete(db.doc(shareDocPath(uid, id)));
  batch.delete(db.doc(`shareLinks/${existing.tokenHash}`));
  await batch.commit();
  await deleteAccessDocs(uid, existing);
}

export async function resolveShareToken(token: string): Promise<StoredShare | null> {
  if (!token || token.length < 20) return null;
  const db = getAdminDb();
  const hash = sha256(token);
  const index = await db.doc(`shareLinks/${hash}`).get();
  if (!index.exists) return null;
  const data = index.data() ?? {};
  const ownerUid = typeof data.ownerUid === 'string' ? data.ownerUid : '';
  const shareId = typeof data.shareId === 'string' ? data.shareId : '';
  if (!ownerUid || !shareId) return null;
  const share = await getOwnedShare(ownerUid, shareId);
  if (!share || share.tokenHash !== hash) return null;
  if (share.expiresAt && new Date(share.expiresAt).getTime() <= Date.now()) return null;
  return share;
}

export function authorizeShare(share: StoredShare, user: SessionUser | null): ShareAuthorization {
  const folderEditor = (role: ShareRole): ShareRole => (share.kind === 'folder' ? role : 'viewer');
  if (user?.uid === share.ownerUid) return { ok: true, user, role: folderEditor('editor') };
  if (share.access === 'anyone') return { ok: true, user, role: folderEditor(share.role) };
  if (!user) return { ok: false, requiresAuth: true, reason: 'Sign in to view this shared item.' };
  const role = shareRoleFor(share, user.email);
  if (role) return { ok: true, user, role: folderEditor(role) };
  return { ok: false, requiresAuth: false, reason: 'This item was not shared with your account.' };
}

export async function authorizeShareRequest(
  req: Request,
  token: string,
  options: { requireEditor?: boolean } = {},
): Promise<{ share: StoredShare; user: SessionUser | null; role: ShareRole }> {
  const share = await resolveShareToken(token);
  if (!share) throw new ApiError(404, 'SHARE_NOT_FOUND', 'This share link is invalid or expired.');
  const user = await optionalApiUser(req);
  const authorization = authorizeShare(share, user);
  if (!authorization.ok) {
    if (authorization.requiresAuth) {
      throw new ApiError(401, 'SHARE_SIGN_IN_REQUIRED', authorization.reason);
    }
    throw new ApiError(403, 'SHARE_ACCESS_DENIED', authorization.reason, {
      signedInAs: user?.email ?? null,
    });
  }
  if (options.requireEditor && authorization.role !== 'editor') {
    throw new ApiError(403, 'SHARE_VIEW_ONLY', 'This shared link is view-only.');
  }
  return { share, user, role: authorization.role };
}

export function shareSubpath(share: StoredShare, relative: string): string {
  let clean: string;
  try {
    clean = normalizeFolderPath(relative);
  } catch (error) {
    if (error instanceof PathError) throw new ApiError(400, error.code, error.message);
    throw error;
  }
  const full = `${share.path}${clean}`;
  if (!full.startsWith(share.path)) {
    throw new ApiError(400, 'INVALID_PATH', 'That path is outside the shared folder.');
  }
  return full;
}

export function assertSharedFile(share: StoredShare, providerId: string, key: string): void {
  try {
    assertLogicalKey(key);
  } catch (error) {
    if (error instanceof PathError) throw new ApiError(400, error.code, error.message);
    throw error;
  }
  if (share.kind === 'file') {
    if (share.providerId !== providerId || share.path !== key) {
      throw new ApiError(404, 'NOT_FOUND', 'This file is not part of the share.');
    }
    return;
  }
  if (!key.startsWith(share.path)) {
    throw new ApiError(404, 'NOT_FOUND', 'This file is not part of the shared folder.');
  }
}

export async function listSharedWithMe(uid: string, email: string | null): Promise<ShareView[]> {
  if (!email) return [];
  const snapshot = await getAdminDb().collection(`shareAccess/${emailHash(email)}/shares`).get();
  const shares: ShareView[] = [];
  for (const doc of snapshot.docs) {
    const data = doc.data();
    const ownerUid = typeof data.ownerUid === 'string' ? data.ownerUid : '';
    if (!ownerUid) continue;
    const share = await getOwnedShare(ownerUid, doc.id);
    if (!share || share.access !== 'restricted') continue;
    const role = shareRoleFor(share, email);
    if (!role) continue;
    if (share.expiresAt && new Date(share.expiresAt).getTime() <= Date.now()) continue;
    const view = toView(share);
    shares.push({ ...view, role, allowedEmails: [], recipients: [] });
  }
  return shares.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

type SharePathUpdate = { id: string; path: string; name?: string };

async function updateShareTargets(uid: string, updates: SharePathUpdate[]): Promise<void> {
  if (!updates.length) return;
  const db = getAdminDb();
  const updatedAt = new Date().toISOString();
  for (let offset = 0; offset < updates.length; offset += 400) {
    const batch = db.batch();
    for (const update of updates.slice(offset, offset + 400)) {
      batch.update(db.doc(shareDocPath(uid, update.id)), {
        path: update.path,
        ...(update.name ? { name: update.name } : {}),
        updatedAt,
      });
    }
    await batch.commit();
  }
}

export async function updateSharesForFileMove(
  uid: string,
  providerId: string,
  oldKey: string,
  newKey: string,
  newName: string,
): Promise<void> {
  const shares = await listOwnedShares(uid);
  await updateShareTargets(
    uid,
    shares
      .filter((share) => share.kind === 'file' && share.providerId === providerId && share.path === oldKey)
      .map((share) => ({ id: share.id, path: newKey, name: newName })),
  );
}

export async function updateSharesForFolderMove(
  uid: string,
  oldPath: string,
  newPath: string,
  newName: string,
): Promise<void> {
  const shares = await listOwnedShares(uid);
  await updateShareTargets(
    uid,
    shares
      .filter((share) => share.path === oldPath || share.path.startsWith(oldPath))
      .map((share) => ({
        id: share.id,
        path: `${newPath}${share.path.slice(oldPath.length)}`,
        ...(share.kind === 'folder' && share.path === oldPath ? { name: newName } : {}),
      })),
  );
}
