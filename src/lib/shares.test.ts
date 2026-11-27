import { describe, expect, it } from 'vitest';
import { authorizeShare, normalizeShareRecipients, shareRoleFor, type StoredShare } from './shares';

const share = {
  id: 'share-1',
  kind: 'folder',
  name: 'Team',
  path: 'team/',
  providerId: null,
  access: 'restricted',
  role: 'viewer',
  allowedEmails: ['viewer@example.com', 'editor@example.com'],
  recipients: [
    { email: 'viewer@example.com', role: 'viewer' },
    { email: 'editor@example.com', role: 'editor' },
  ],
  expiresAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  ownerUid: 'owner-uid',
  ownerName: 'Owner',
  ownerEmail: 'owner@example.com',
  token: 'token',
  tokenHash: 'hash',
  url: 'https://example.com/s/token',
} satisfies StoredShare;

function user(email: string) {
  return {
    uid: email,
    email,
    displayName: null,
    photoURL: null,
    canManageProviders: false,
  };
}

describe('share recipient permissions', () => {
  it('normalizes recipients, lowercases emails, and keeps roles independent', () => {
    expect(
      normalizeShareRecipients(
        [
          { email: ' Viewer@Example.com ', role: 'viewer' },
          { email: 'editor@example.com', role: 'editor' },
          { email: 'viewer@example.com', role: 'editor' },
        ],
        [],
        'viewer',
      ),
    ).toEqual([
      { email: 'viewer@example.com', role: 'editor' },
      { email: 'editor@example.com', role: 'editor' },
    ]);
  });

  it('supports legacy allowedEmails by applying the fallback role', () => {
    expect(normalizeShareRecipients(undefined, ['Legacy@Example.com'], 'editor')).toEqual([
      { email: 'legacy@example.com', role: 'editor' },
    ]);
  });

  it('resolves each recipient role and rejects uninvited users', () => {
    expect(shareRoleFor(share, 'viewer@example.com')).toBe('viewer');
    expect(shareRoleFor(share, 'editor@example.com')).toBe('editor');
    expect(shareRoleFor(share, 'other@example.com')).toBeNull();

    const viewer = authorizeShare(share, user('viewer@example.com'));
    expect(viewer).toMatchObject({ ok: true, role: 'viewer' });
    const editor = authorizeShare(share, user('editor@example.com'));
    expect(editor).toMatchObject({ ok: true, role: 'editor' });
    expect(authorizeShare(share, user('other@example.com'))).toMatchObject({ ok: false });
    expect(authorizeShare(share, null)).toMatchObject({ ok: false, requiresAuth: true });
  });

  it('clamps file shares to viewer permission', () => {
    const fileShare: StoredShare = {
      ...share,
      kind: 'file',
      providerId: 'provider-1',
      path: 'team/file.txt',
      recipients: [{ email: 'editor@example.com', role: 'editor' }],
    } as StoredShare;
    expect(authorizeShare(fileShare, user('editor@example.com'))).toMatchObject({ ok: true, role: 'viewer' });
  });
});
