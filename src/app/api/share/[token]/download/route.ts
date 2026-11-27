import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { ApiError, publicRoute } from '@/lib/auth/api';
import { assertSharedFile, authorizeShareRequest } from '@/lib/shares';
import { presignedDownloadUrl } from '@/lib/files/serve';

export const runtime = 'nodejs';

export const GET = publicRoute<{ token: string }>(async (req: NextRequest, context) => {
  const { token } = await context.params;
  const { share } = await authorizeShareRequest(req, token);
  const url = new URL(req.url);
  const key = url.searchParams.get('key') ?? (share.kind === 'file' ? share.path : '');
  const providerId = url.searchParams.get('providerId') ?? share.providerId ?? '';
  if (!key || !providerId) throw new ApiError(400, 'VALIDATION', 'providerId and key are required.');
  assertSharedFile(share, providerId, key);
  const location = await presignedDownloadUrl(share.ownerUid, providerId, key, 300);
  return new NextResponse(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } });
});
