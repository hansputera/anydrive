import { NextResponse, type NextRequest } from 'next/server';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { listFolderChildren } from '@/lib/s3/unified';
import { normalizeFolderPath, PathError } from '@/lib/s3/paths';

export const runtime = 'nodejs';

export const GET = protectedRoute(async (req: NextRequest, user) => {
  const url = new URL(req.url);
  let path = '';
  try {
    path = normalizeFolderPath(url.searchParams.get('prefix') ?? '');
  } catch (error) {
    if (error instanceof PathError) throw new ApiError(400, error.code, error.message);
    throw error;
  }
  const result = await listFolderChildren(user.uid, path);
  return NextResponse.json({ path, ...result });
});
