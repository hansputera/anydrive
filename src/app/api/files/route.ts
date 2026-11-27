import { NextResponse, type NextRequest } from 'next/server';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { listUnified } from '@/lib/s3/unified';
import { normalizeFolderPath, PathError } from '@/lib/s3/paths';
import { buildProvidersResponse } from '@/lib/usage/summary';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function parsePrefix(value: string | null): string {
  try {
    return normalizeFolderPath(value ?? '');
  } catch (error) {
    if (error instanceof PathError) throw new ApiError(400, error.code, error.message);
    throw error;
  }
}

export const GET = protectedRoute(async (req: NextRequest, user) => {
  const url = new URL(req.url);
  const prefix = parsePrefix(url.searchParams.get('prefix'));
  const cursor = url.searchParams.get('cursor');
  const refresh = url.searchParams.get('refresh') === '1';
  const [listing, providers] = await Promise.all([
    listUnified(user.uid, prefix, cursor, refresh).catch((error: unknown) => {
      if (error instanceof Error && 'code' in error && error.code === 'INVALID_CURSOR') {
        throw new ApiError(400, 'INVALID_CURSOR', error.message);
      }
      throw error;
    }),
    buildProvidersResponse(user.uid),
  ]);
  return NextResponse.json({
    prefix,
    ...listing,
    canUpload: providers.uploadAvailability.canUpload,
    uploadUnavailableReason: providers.uploadAvailability.reason,
  });
});
