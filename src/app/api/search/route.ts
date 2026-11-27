import { NextResponse, type NextRequest } from 'next/server';
import { ApiError, protectedRoute } from '@/lib/auth/api';
import { searchDrive } from '@/lib/s3/unified';

export const runtime = 'nodejs';

export const GET = protectedRoute(async (req: NextRequest, user) => {
  const url = new URL(req.url);
  const query = (url.searchParams.get('q') ?? '').trim();
  if (query.length < 2 || query.length > 100) {
    throw new ApiError(400, 'VALIDATION', 'Search terms must be between 2 and 100 characters.');
  }
  return NextResponse.json(await searchDrive(user.uid, query));
});
