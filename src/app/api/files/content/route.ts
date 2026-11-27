import 'server-only';
import { type NextRequest } from 'next/server';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { serveFileContent, type ImageVariant } from '@/lib/files/serve';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const GET = protectedRoute(async (req: NextRequest, user) => {
  const url = new URL(req.url);
  const providerId = url.searchParams.get('providerId') ?? '';
  const key = url.searchParams.get('key') ?? '';
  if (!providerId || !key) throw new ApiError(400, 'VALIDATION', 'providerId and key are required.');
  const rawVariant = url.searchParams.get('variant');
  if (rawVariant && rawVariant !== 'thumb' && rawVariant !== 'preview') {
    throw new ApiError(400, 'VALIDATION', 'variant must be thumb or preview.');
  }
  const variant: ImageVariant | undefined =
    rawVariant === 'thumb' || rawVariant === 'preview' ? rawVariant : undefined;
  return serveFileContent(user.uid, providerId, key, req.headers.get('range') ?? undefined, variant);
});
