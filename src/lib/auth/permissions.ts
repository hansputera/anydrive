export function parseProviderAdminEmails(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(
    value
      .filter((email): email is string => typeof email === 'string')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  )];
}

/**
 * Provider management is deny-by-default. An empty list means nobody can
 * add, edit, or remove storage providers.
 */
export function isProviderAdmin(email: string | null, admins: string[], emailVerified = true): boolean {
  if (admins.length === 0) return false;
  return Boolean(email && emailVerified && admins.includes(email.trim().toLowerCase()));
}
