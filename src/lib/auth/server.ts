import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { getAdminAuth } from '@/lib/firebase/admin';
import { isProviderAdmin } from '@/lib/auth/permissions';
import { getProviderAdminEmails } from '@/lib/auth/provider-admins';

export type SessionUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  canManageProviders: boolean;
};

export const SESSION_COOKIE = '__session';

export async function verifySessionCookie(cookie: string): Promise<SessionUser | null> {
  try {
    const decoded = await getAdminAuth().verifySessionCookie(cookie, true);
    const email = decoded.email ?? null;
    const providerAdmins = await getProviderAdminEmails();
    return {
      uid: decoded.uid,
      email,
      displayName: (decoded.name as string | undefined) ?? null,
      photoURL: (decoded.picture as string | undefined) ?? null,
      canManageProviders: isProviderAdmin(email, providerAdmins, decoded.email_verified === true),
    };
  } catch {
    return null;
  }
}

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const cookie = store.get(SESSION_COOKIE)?.value;
  if (!cookie) return null;
  return verifySessionCookie(cookie);
});

export async function requirePageUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  return user;
}

export function parseCookieHeader(header: string | null): Record<string, string> {
  if (!header) return {};
  return header.split(';').reduce<Record<string, string>>((acc, part) => {
    const index = part.indexOf('=');
    if (index === -1) return acc;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) acc[key] = decodeURIComponent(value);
    return acc;
  }, {});
}

export async function requireApiUser(req: NextRequest | Request): Promise<SessionUser> {
  const cookie = parseCookieHeader(req.headers.get('cookie'))[SESSION_COOKIE];
  if (!cookie) throw new UnauthorizedError();
  const user = await verifySessionCookie(cookie);
  if (!user) throw new UnauthorizedError();
  return user;
}

export async function optionalApiUser(req: NextRequest | Request): Promise<SessionUser | null> {
  const cookie = parseCookieHeader(req.headers.get('cookie'))[SESSION_COOKIE];
  if (!cookie) return null;
  return verifySessionCookie(cookie);
}

export class UnauthorizedError extends Error {
  status = 401;
  code = 'UNAUTHORIZED';
  constructor() {
    super('Sign in to continue.');
  }
}
