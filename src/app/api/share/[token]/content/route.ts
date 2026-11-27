import 'server-only';
import { type NextRequest } from 'next/server';
import { ApiError, publicRoute } from '@/lib/auth/api';
import { assertSharedFile, authorizeShareRequest } from '@/lib/shares';
import { serveFileContent, type ImageVariant } from '@/lib/files/serve';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const GET = publicRoute<{ token: string }>(async (req: NextRequest, context) => {
  const { token } = await context.params;
  const { share } = await authorizeShareRequest(req, token);
  const url = new URL(req.url);
  const key = url.searchParams.get('key') ?? (share.kind === 'file' ? share.path : '');
  const providerId = url.searchParams.get('providerId') ?? share.providerId ?? '';
  if (!key || !providerId) throw new ApiError(400, 'VALIDATION', 'providerId and key are required.');
  assertSharedFile(share, providerId, key);
  const rawVariant = url.searchParams.get('variant');
  if (rawVariant && rawVariant !== 'thumb' && rawVariant !== 'preview') {
    throw new ApiError(400, 'VALIDATION', 'variant must be thumb or preview.');
  }
  const variant: ImageVariant | undefined =
    rawVariant === 'thumb' || rawVariant === 'preview' ? rawVariant : undefined;
  return serveFileContent(share.ownerUid, providerId, key, req.headers.get('range') ?? undefined, variant);
});
