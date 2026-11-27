import 'server-only';
import { getAdminDb } from '@/lib/firebase/admin';
import { parseProviderAdminEmails } from '@/lib/auth/permissions';

const ADMIN_DOC = 'config/providerAdmins';
const CACHE_TTL_MS = 30_000;

let cache: { emails: string[]; expiresAt: number } | null = null;

function fallbackEmails(): string[] {
  return parseProviderAdminEmails(
    (process.env.ANYDRIVE_ADMIN_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim())
      .filter(Boolean),
  );
}

/**
 * Firestore is the source of truth. The environment variable is only a
 * bootstrap/emergency fallback when the document is missing or unreadable.
 * Reads are cached briefly so every API call does not add a Firestore read.
 */
export async function getProviderAdminEmails(): Promise<string[]> {
  if (cache && cache.expiresAt > Date.now()) return cache.emails;

  let emails: string[] | null = null;
  try {
    const snapshot = await getAdminDb().doc(ADMIN_DOC).get();
    if (snapshot.exists) {
      const data = snapshot.data();
      if (Array.isArray(data?.emails)) emails = parseProviderAdminEmails(data.emails);
    }
  } catch (error) {
    console.error('[admins] could not read provider admin list:', error instanceof Error ? error.message : 'unknown error');
  }

  const resolved = emails ?? fallbackEmails();
  cache = { emails: resolved, expiresAt: Date.now() + CACHE_TTL_MS };
  return resolved;
}
