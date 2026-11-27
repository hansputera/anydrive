import { NextResponse } from 'next/server';
import { ApiError, assertCanManageProviders, protectedRoute } from '@/lib/auth/api';
import { getProviderConfig } from '@/lib/firestore/providers';
import { measureStorage } from '@/lib/s3/measure';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const POST = protectedRoute<{ id: string }>(async (req, user, context) => {
  assertCanManageProviders(user);
  const { id } = await context.params;
  const provider = await getProviderConfig(user.uid, id);
  if (!provider) throw new ApiError(404, 'NOT_FOUND', 'Provider not found.');
  const body = (await req.json().catch(() => ({}))) as { cursor?: string | null; reset?: boolean };
  if (body.cursor !== undefined && body.cursor !== null && typeof body.cursor !== 'string') {
    throw new ApiError(400, 'VALIDATION', 'Invalid cursor.');
  }
  const result = await measureStorage(user.uid, id, { cursor: body.cursor, reset: body.reset === true });
  return NextResponse.json(result);
});
