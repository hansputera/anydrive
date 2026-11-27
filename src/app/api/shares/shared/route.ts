import { NextResponse } from 'next/server';
import { protectedRoute } from '@/lib/auth/api';
import { listSharedWithMe } from '@/lib/shares';

export const runtime = 'nodejs';

export const GET = protectedRoute(async (_req, user) => {
  return NextResponse.json({ shares: await listSharedWithMe(user.uid, user.email) });
});
