import 'server-only';
import { NextResponse } from 'next/server';
import { protectedRoute } from '@/lib/auth/api';
import { partsSchema } from '@/lib/validation/upload';
import { getUploadPartUrls } from '@/lib/upload/pipeline';

export const runtime = 'nodejs';

export const POST = protectedRoute(async (req, user) => {
  const body = partsSchema.parse(await req.json());
  return NextResponse.json(await getUploadPartUrls(user.uid, body));
});
