export function parseProviderAdminEmails(value = process.env.ANYDRIVE_ADMIN_EMAILS): string[] {
  return (value ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Empty configuration keeps provider management open for local development and
 * existing self-hosted installs. A configured list is deny-by-default.
 */
export function isProviderAdmin(
  email: string | null,
  value = process.env.ANYDRIVE_ADMIN_EMAILS,
  emailVerified = true,
): boolean {
  const admins = parseProviderAdminEmails(value);
  if (admins.length === 0) return true;
  return Boolean(email && emailVerified && admins.includes(email.trim().toLowerCase()));
}
