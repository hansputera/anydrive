import 'server-only';
import { NextResponse } from 'next/server';
import { protectedRoute } from '@/lib/auth/api';
import { initUploadSchema } from '@/lib/validation/upload';
import { createUploadSession } from '@/lib/upload/pipeline';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const POST = protectedRoute(async (req, user) => {
  const raw = initUploadSchema.parse(await req.json());
  return NextResponse.json(await createUploadSession(user.uid, raw));
});
